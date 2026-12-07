// Root of boldsea.loc (the eventflow-core build) for the replayer, the validator and the probes.
// Order: BOLDSEA_ROOT; otherwise the first boldsea.loc directory next to the project or one of its ancestors —
// so it is also found from a worktree in .claude/worktrees/<name>/ (then it is a sibling of the main checkout).
'use strict';
const fs = require('fs');
const path = require('path');

function boldseaRoot(project = path.resolve(__dirname, '..')) {
  if (process.env.BOLDSEA_ROOT) return path.resolve(process.env.BOLDSEA_ROOT);
  for (let d = path.resolve(project); ; d = path.dirname(d)) {
    const c = path.join(path.dirname(d), 'boldsea.loc');
    if (fs.existsSync(path.join(c, 'packages', 'eventflow-core'))) return c;
    if (path.dirname(d) === d) break;
  }
  throw new Error(`boldsea.loc not found next to ${project} or its ancestors; set BOLDSEA_ROOT`);
}

module.exports = { boldseaRoot };
