package mirro;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/boards/{board}/objects")
public class ObjectController {
    private static final Set<String> TYPES = Set.of("sticky", "rect", "ellipse", "text", "connector", "frame");
    private final JdbcTemplate db;
    private final RestClient sync;

    public ObjectController(JdbcTemplate db, @Value("${app.sync-url}") String url,
                            @Value("${app.internal-secret}") String secret) {
        this.db = db;
        // plain HTTP/1.1 client: no upgrade headers that the WebSocket server could misread
        this.sync = RestClient.builder().requestFactory(new SimpleClientHttpRequestFactory())
            .baseUrl(url).defaultHeader("x-internal-secret", secret).build();
    }

    @GetMapping
    public Map<?, ?> list(@PathVariable UUID board, @AuthenticationPrincipal Jwt jwt) {
        role(board, jwt);   // any member may read
        return sync.get().uri("/internal/boards/{b}/objects", board).retrieve().body(Map.class);
    }

    @PostMapping
    public Map<?, ?> create(@PathVariable UUID board, @RequestBody Map<String, Object> body,
                            @AuthenticationPrincipal Jwt jwt) {
        requireWrite(board, jwt);
        validate(body);
        if (!body.containsKey("type")) throw bad("type is required");
        return sync.post().uri("/internal/boards/{b}/objects", board).body(body).retrieve().body(Map.class);
    }

    @PatchMapping("/{id}")
    public Map<?, ?> update(@PathVariable UUID board, @PathVariable UUID id,
                            @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
        requireWrite(board, jwt);
        validate(body);
        try {
            return sync.put().uri("/internal/boards/{b}/objects/{id}", board, id)
                .body(body).retrieve().body(Map.class);
        } catch (HttpClientErrorException.NotFound e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "object not found");
        }
    }

    private String role(UUID board, Jwt jwt) {
        var roles = db.queryForList("select role from board_members where board_id = ? and user_id = ?",
            String.class, board, UUID.fromString(jwt.getSubject()));
        if (roles.isEmpty()) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return roles.get(0);
    }

    private void requireWrite(UUID board, Jwt jwt) {
        if (!Set.of("owner", "editor").contains(role(board, jwt)))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private void validate(Map<String, Object> body) {
        body.forEach((key, value) -> {
            boolean ok = switch (key) {
                case "type" -> value instanceof String s && TYPES.contains(s);
                case "x", "y", "w", "h" -> value instanceof Number;
                case "text" -> value instanceof String;
                default -> false;
            };
            if (!ok) throw bad("invalid field: " + key);
        });
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}