import type { Step } from './levelBot'

/**
 * A known solution for every shipped level, played by tests/levelBot.ts.
 *   to:    walk (BFS on the live grid) to a cell
 *   moves: exact moves (U/D/L/R) for digs, pushes and side-steps
 *   use:   walk next to a chest/lever and bump it
 */
export const LEVEL_PLANS: Record<string, Step[]> = {
  'angkor-01': [
    // lower cave first, before the boulder stack seals its shaft
    { to: [1, 9] }, { to: [1, 12] }, { use: [5, 11] },
    { to: [1, 3] },
    { to: [2, 4] }, { moves: 'RR' },             // take the diamond under the stack, step clear
    { to: [4, 1] }, { moves: 'RRR' },            // boulder through the fire, down onto the plate
    { to: [13, 1] }, { to: [11, 3] },
    { to: [10, 8] }, { moves: 'RR' },
    { to: [8, 10] }, { moves: 'RR' },
    { to: [20, 1] },                             // through the gate
    { to: [17, 10] },                            // through the lock
    { use: [15, 12] },                           // red chest behind the orange door
    { use: [18, 10] },                           // lever: blue opens, orange closes
    { to: [17, 12] }, { to: [20, 12] },
  ],
  'angkor-02': [
    { to: [2, 3] }, { to: [4, 4] },
    { to: [4, 1] }, { moves: 'RRRRR' },          // one boulder, two fires, onto the plate
    { to: [13, 2] }, { to: [12, 5] },
    { use: [20, 1] }, { use: [20, 3] }, { to: [18, 5] },
    { to: [1, 12] },
    { to: [2, 9] }, { moves: 'RRRR' },           // one-way vault
    { to: [6, 12] },
    { to: [9, 11] },                             // through the lock
    { to: [10, 9] },
    { to: [11, 10] }, { moves: 'RR' },
    { to: [16, 9] },
    { use: [18, 13] },                           // red chest behind the orange door
    { use: [16, 12] },                           // lever
    { to: [18, 12] }, { to: [20, 12] },
  ],
  'bavaria-01': [
    { to: [2, 2] }, { to: [4, 5] }, { to: [8, 1] }, { to: [11, 1] },
    { to: [6, 4] }, { moves: 'RRRRR' },          // plate 1 (before touching the hanging diamond)
    { to: [9, 3] }, { moves: 'RR' },             // now take it; the boulder drops into the empty corridor
    { to: [2, 9] }, { to: [1, 12] }, { to: [3, 11] },
    { to: [4, 9] }, { moves: 'RL' },             // plate 2
    { to: [19, 2] }, { to: [15, 4] },            // through the gate
    { to: [15, 5] }, { moves: 'RL' },            // boulder through the fire
    { use: [17, 6] },                            // key chest
    { to: [15, 10] },                            // through the lock
    { to: [16, 11] },
    { use: [20, 11] },                           // red chest behind the orange door
    { to: [16, 13] }, { moves: 'RR' },
    { use: [15, 13] },                           // lever
    { to: [20, 13] },
  ],
  'bavaria-02': [
    { to: [5, 2] }, { to: [1, 6] }, { to: [2, 10] }, { to: [5, 12] },
    { to: [2, 5] }, { moves: 'RR' },             // key 1 from under the stack
    { to: [7, 11] },                             // lock 1
    { to: [7, 3] }, { moves: 'RR' },             // boulder off the ledge, through the fire
    { to: [11, 5] },                             // key 2
    { to: [9, 1] }, { to: [8, 9] },
    { to: [8, 11] }, { moves: 'RR' },
    { to: [10, 12] },
    { use: [8, 12] }, { use: [12, 12] }, { use: [8, 12] },   // lever on, red chest, lever off
    { to: [14, 2] },                             // lock 2
    { to: [15, 3] }, { to: [17, 6] },
    { to: [18, 2] }, { moves: 'RL' },            // plate drop opens the gate
    { to: [20, 9] }, { moves: 'LLLLLL' },        // one-way vault
    { use: [14, 10] },                           // key 3 chest
    { to: [14, 12] }, { to: [17, 11] },          // lock 3
    { to: [20, 12] },
  ],
  'tibet-01': [
    { to: [3, 2] }, { to: [2, 5] },
    { to: [3, 5] }, { moves: 'RR' },
    { to: [9, 6] },                              // checkpoint
    { to: [11, 1] }, { to: [13, 6] }, { to: [15, 4] }, { to: [17, 1] }, { to: [19, 6] },
    { to: [19, 2] }, { moves: 'LR' },            // plate drop opens the gate
    { to: [3, 8] },
    { to: [2, 9] }, { moves: 'RRRRR' },          // one boulder, two fires, into the pit
    { use: [10, 9] },                            // key chest
    { to: [2, 12] }, { to: [6, 12] }, { to: [9, 11] },
    { to: [12, 12] },                            // through the lock
    { to: [13, 12] },
    { to: [13, 10] }, { moves: 'RR' },
    { to: [16, 10] }, { moves: 'RR' },
    { to: [19, 9] },
    { use: [20, 7] },                            // red chest behind the orange door
    { use: [12, 13] },                           // lever
    { to: [20, 13] },
  ],
  'tibet-02': [
    // lower cave first: its plate and chest, before the stack falls down the shaft
    { to: [1, 10] }, { to: [5, 13] }, { use: [7, 9] },
    { to: [5, 9] }, { moves: 'RL' },             // plate 1
    { to: [1, 5] },
    { to: [2, 4] }, { moves: 'RR' },
    { to: [4, 1] }, { moves: 'RRRRR' },          // plate 2 via two fires
    { to: [13, 3] }, { to: [15, 6] },
    { use: [20, 1] }, { to: [18, 3] },           // key 1 behind the gate
    { to: [13, 8] },                             // lock 1
    { to: [10, 8] },
    { to: [10, 12] }, { to: [14, 13] },
    { to: [11, 12] }, { moves: 'RR' },
    { use: [11, 8] },                            // lever: blue (vault) opens, orange closes
    { to: [14, 9] }, { moves: 'RRRRR' },         // one-way vault
    { use: [20, 9] },                            // key 2
    { to: [19, 12] },                            // lock 2
    { to: [17, 12] }, { to: [20, 13] },
  ],
}
