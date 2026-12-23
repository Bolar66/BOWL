exports.shorthands = undefined;

// The first games were saved without a winner, and the winner was worked out from the wins each time. That is no longer
// possible: a player who reached the target together with a bot may have lost the deciding round to it. The winners of the old
// games are therefore saved here, and after this a finished game without a winner was not won by any player.
exports.up = (pgm) => {
  pgm.sql(`
    UPDATE games SET winner_user_id = found.user_id
      FROM (SELECT gp.game_id, MIN(gp.user_id) AS user_id
              FROM game_players gp
              JOIN games g ON g.id = gp.game_id
             WHERE g.status = 'finished' AND g.winner_user_id IS NULL AND gp.wins >= g.wins_required
               AND NOT EXISTS (
                 SELECT 1 FROM round_picks p
                  WHERE p.user_id = gp.user_id AND p.outcome = 'loss'
                    AND p.round_id = (SELECT MAX(r.id) FROM rounds r WHERE r.game_id = g.id))
             GROUP BY gp.game_id HAVING COUNT(*) = 1) found
     WHERE games.id = found.game_id`);
};

// The winners are right also for the older version of the app
exports.down = () => {};
