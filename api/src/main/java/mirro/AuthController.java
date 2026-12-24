package mirro;

import java.time.Instant;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class AuthController {
    private final JdbcTemplate db;
    private final JwtEncoder encoder;
    private final BCryptPasswordEncoder bcrypt = new BCryptPasswordEncoder();

    public AuthController(JdbcTemplate db, JwtEncoder encoder) { this.db = db; this.encoder = encoder; }

    @PostMapping("/auth/register")
    @Transactional
    public Map<String, String> register(@RequestBody Map<String, String> b) {
        String name = b.getOrDefault("name", ""), email = b.getOrDefault("email", ""),
            password = b.getOrDefault("password", "");
        if (!name.matches("[\\w.]+") || !email.contains("@") || password.length() < 8)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        UUID id = UUID.randomUUID();
        try {
            db.update("insert into users(id,name,email,password_hash) values (?,?,?,?)",
                id, name, email, bcrypt.encode(password));
        } catch (DuplicateKeyException e) { throw new ResponseStatusException(HttpStatus.CONFLICT); }
        db.update("insert into workspaces(name,owner_id) values ('My workspace',?)", id);
        return session(id, name);
    }

    @PostMapping("/auth/login")
    public Map<String, String> login(@RequestBody Map<String, String> b) {
        var rows = db.queryForList("select id,name,password_hash from users where email=?", b.get("email"));
        if (rows.isEmpty() || !bcrypt.matches(b.getOrDefault("password", ""), (String) rows.get(0).get("password_hash")))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return session((UUID) rows.get(0).get("id"), (String) rows.get(0).get("name"));
    }

    private Map<String, String> session(UUID id, String name) {
        var claims = JwtClaimsSet.builder().subject(id.toString()).expiresAt(Instant.now().plusSeconds(86400)).build();
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        return Map.of("name", name, "token", encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue());
    }

    @GetMapping("/workspaces")
    public List<Map<String, Object>> workspaces(@AuthenticationPrincipal Jwt jwt) {
        return db.queryForList("select id,name from workspaces where owner_id=?", me(jwt));
    }

    @PostMapping("/workspaces")
    public void createWorkspace(@RequestBody Map<String, String> b, @AuthenticationPrincipal Jwt jwt) {
        db.update("insert into workspaces(name,owner_id) values (?,?)", b.get("name"), me(jwt));
    }

    @GetMapping("/boards")
    public List<Map<String, Object>> boards(@AuthenticationPrincipal Jwt jwt) {
        return db.queryForList("select b.id,b.name,m.role from boards b join board_members m on m.board_id=b.id where m.user_id=?", me(jwt));
    }

    @PostMapping("/boards")
    @Transactional
    public void createBoard(@RequestBody Map<String, String> b, @AuthenticationPrincipal Jwt jwt) {
        UUID id = UUID.randomUUID(), ws = UUID.fromString(b.get("workspaceId"));
        if (db.queryForList("select 1 from workspaces where id=? and owner_id=?", ws, me(jwt)).isEmpty())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        db.update("insert into boards(id,name,workspace_id) values (?,?,?)", id, b.get("name"), ws);
        db.update("insert into board_members values (?,?,'owner')", id, me(jwt));
    }

    @PostMapping("/boards/{board}/share")
    public Map<String, Object> share(@PathVariable UUID board, @RequestBody Map<String, String> b,
                                     @AuthenticationPrincipal Jwt jwt) {
        if (db.queryForList("select 1 from board_members where board_id=? and user_id=? and role='owner'", board, me(jwt)).isEmpty())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return db.queryForMap("insert into share_links(board_id,role) values (?,?) returning token", board, b.get("role"));
    }

    @PostMapping("/join/{link}")
    public void join(@PathVariable UUID link, @AuthenticationPrincipal Jwt jwt) {
        db.update("insert into board_members select board_id, ?, role from share_links where token=? on conflict do nothing", me(jwt), link);
    }

    private UUID me(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }
}