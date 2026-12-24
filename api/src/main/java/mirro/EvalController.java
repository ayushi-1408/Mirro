package mirro;

import java.time.Instant;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@ConditionalOnProperty(name = "eval.hooks-enabled", havingValue = "true")
public class EvalController {
    private final JdbcTemplate db;
    private final JwtEncoder encoder;

    public EvalController(JdbcTemplate db, JwtEncoder encoder) { this.db = db; this.encoder = encoder; }

    @PostMapping("/api/eval/session")
    @Transactional
    public Map<String, String> session() {
        UUID board = UUID.randomUUID();
        db.update("insert into boards values (?, 'Eval board')", board);
        Map<String, String> out = new LinkedHashMap<>();
        out.put("board_id", board.toString());
        for (String role : List.of("owner", "editor", "commenter", "viewer")) {
            UUID user = UUID.randomUUID();
            db.update("insert into users values (?, ?)", user, "eval-" + role);
            db.update("insert into board_members values (?, ?, ?)", board, user, role);
            var claims = JwtClaimsSet.builder().subject(user.toString())
                .expiresAt(Instant.now().plusSeconds(86400)).build();
            var header = JwsHeader.with(MacAlgorithm.HS256).build();
            out.put(role + "_token", encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue());
        }
        return out;
    }
}