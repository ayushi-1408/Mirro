package mirro;

import java.util.*;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class CommentController {
    private final JdbcTemplate db;
    public CommentController(JdbcTemplate db) { this.db = db; }

    @GetMapping("/boards/{board}/comments")
    public List<Map<String, Object>> list(@PathVariable UUID board, @RequestParam UUID objectId,
                                          @AuthenticationPrincipal Jwt jwt) {
        role(board, jwt);
        return db.queryForList("select c.id,c.parent_id,c.body,u.name from comments c join users u on u.id=c.author where board_id=? and object_id=? order by c.id", board, objectId);
    }

    @PostMapping("/boards/{board}/comments")
    public void add(@PathVariable UUID board, @RequestBody Map<String, String> b, @AuthenticationPrincipal Jwt jwt) {
        if (role(board, jwt).equals("viewer")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        String body = b.get("body"), parent = b.get("parentId");
        UUID object = UUID.fromString(b.get("objectId"));
        db.update("insert into comments(board_id,object_id,parent_id,author,body) values (?,?,?,?,?)",
            board, object, parent == null ? null : Long.valueOf(parent), UUID.fromString(jwt.getSubject()), body);
        var mentions = Pattern.compile("@([\\w.]+)").matcher(body);
        while (mentions.find())
            db.update("insert into notifications(user_id,body) select u.id, ? from users u join board_members m on m.user_id=u.id where m.board_id=? and u.name=?",
                "You were mentioned: " + body, board, mentions.group(1));
    }

    @GetMapping("/notifications")
    public List<Map<String, Object>> notifications(@AuthenticationPrincipal Jwt jwt) {
        return db.queryForList("select id,body from notifications where user_id=? order by id desc limit 5",
            UUID.fromString(jwt.getSubject()));
    }

    private String role(UUID board, Jwt jwt) {
        var r = db.queryForList("select role from board_members where board_id=? and user_id=?",
            String.class, board, UUID.fromString(jwt.getSubject()));
        if (r.isEmpty()) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return r.get(0);
    }
}