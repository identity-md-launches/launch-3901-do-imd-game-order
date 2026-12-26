# Shardvale levels

Levels are data, not code. Each level is one file `levels/<id>.json`, and `levels/index.json`
lists them in the order the menu shows them. The menu reads only `levels/index.json`; the chosen
level file is fetched when the player presses Start. Before a round starts the game checks the file
with the same rules as `tools/validate-level.mjs` (both use `src/levelRules.js`). A level that fails
is skipped: the game tries the next level in the list and tells the player which one it skipped.

## Check a level

```sh
node tools/validate-level.mjs levels/greenhollow.json   # prints "ok", exit code 0
node tools/validate-level.mjs levels/index.json         # also checks the index
```

On a problem it prints one line per problem, naming the field, and exits with code 1. It needs
plain Node 18 or newer and no packages.

## levels/index.json

```json
{ "levels": [ { "id": "greenhollow", "name": "Greenhollow Isle" } ] }
```

| Field | Allowed | Meaning |
| --- | --- | --- |
| `levels` | list of 1 or more entries | Menu order |
| `levels[].id` | 2 to 32 characters of `a-z`, `0-9`, `-`, unique | File name without `.json` |
| `levels[].name` | 1 to 40 characters | Name shown in the level picker |

## Level file fields

Unknown fields are rejected so typos do not pass silently. Coordinates are metres, with the village
centre at `x: 0, z: 0`; `x` and `z` must stay within 85% of half the world size
(for `size: 200`, from -85 to 85).

| Field | Allowed | Meaning |
| --- | --- | --- |
| `id` | 2 to 32 characters of `a-z`, `0-9`, `-`; must equal the file name | Level id |
| `name` | 1 to 40 characters | Title shown in play |
| `summary` | 1 to 120 characters | One line shown when the round starts |
| `seed` | whole number 1 to 999999 | Shapes the island, trees, rocks, coins and spawns |
| `size` | whole number 120 to 400 | Width of the square world in metres |
| `biome` | `meadow`, `dunes` or `frost` | Colours and tree style |
| `hills` | 0 to 1 | Height of the hills; 0 is flat, 1 is mountains |
| `trees` | whole number 0 to 400 | Trees placed (fewer when land is short) |
| `rocks` | whole number 0 to 200 | Rocks placed |
| `playerHealth` | whole number 50 to 200 | Starting and maximum health |
| `coins` | whole number 10 to 60 | Coins lying around the island |
| `enemies.start` | whole number 0 to 20, not above `enemies.max` | Thornlings at the start |
| `enemies.max` | whole number 4 to 40 | Most thornlings alive at once |
| `enemies.spawnEvery` | 2 to 30 seconds | Spawn interval at danger 1 |
| `enemies.speed` | 1 to 8 metres per second | Base chase speed |
| `enemies.health` | whole number 1 to 10 | Hit points (a sword hit does 2, a sling stone 1.5; brutes have 3 times this) |
| `enemies.damage` | whole number 1 to 50 | Damage per touch (brutes do 1.5 times this) |
| `enemies.rampEvery` | 20 to 180 seconds | Danger rises by 1 each time this passes, and by 1 for every 2 finished tasks |
| `npcs` | list of 1 to 10 villagers | People on the island |
| `npcs[].id` | 2 to 32 characters of `a-z`, `0-9`, `-`, unique | Used by tasks |
| `npcs[].name` | 1 to 20 characters | Shown over their head |
| `npcs[].x`, `npcs[].z` | inside the world (see above) | Position; the ground is levelled and a land path is raised to it |
| `npcs[].color` | `#rrggbb` | Robe and roof colour |
| `npcs[].line` | 1 to 100 characters | What they say when you talk to them |
| `tasks` | list of 1 to 10 tasks | Finishing all of them wins the round |
| `tasks[].type` | `gather`, `defeat`, `deliver` or `beacon` | What the task asks |
| `tasks[].giver` | id of a villager; each villager gives at most one task | Talk to them to start it |
| `tasks[].text` | 1 to 60 characters | Shown in the task list |
| `tasks[].count` | `gather`: whole number 1 to 12; `defeat`: 1 to 30 | Glowshards to find, or thornlings to defeat |
| `tasks[].to` | `deliver` only: id of another villager | Who receives the parcel |
| `tasks[].x`, `tasks[].z` | `beacon` only: inside the world | Where the beacon stands |

How each task type plays:

- `gather`: talking to the giver scatters `count` glowshards 14 to 54 m around them, or
  farther away when there is too little land. Pick them all up, then talk to the giver again.
- `defeat`: after talking to the giver, every thornling defeated counts. Done when `count` is reached.
- `deliver`: the giver hands over a parcel; talk to the `to` villager to finish.
- `beacon`: after talking to the giver, walk to the beacon and use it (E or Talk) to light it.

Coins, glowshards and thornlings only appear where the player can walk to from the start. On a
`size` under 200, keep `rocks` at 40 or less and `trees` at 100 or less: more can wall off a
villager, and the validator cannot see that.

Pay rule: `coins x 10 + number of tasks x 50` must be 1000 or less, the most one round may pay.
The three shipped levels pay up to 800, 900 and 1000.

## Complete example

```json
{
  "id": "greenhollow",
  "name": "Greenhollow Isle",
  "summary": "A gentle green island. Six villagers need a hand before the thornlings take over.",
  "seed": 4127,
  "size": 200,
  "biome": "meadow",
  "hills": 0.55,
  "trees": 170,
  "rocks": 60,
  "playerHealth": 120,
  "coins": 50,
  "enemies": { "start": 3, "max": 14, "spawnEvery": 9, "speed": 3.2, "health": 3, "damage": 10, "rampEvery": 60 },
  "npcs": [
    { "id": "mira", "name": "Mira", "x": 4, "z": -6, "color": "#d9644a", "line": "Welcome, wayfarer. The isle needs brave hands today." },
    { "id": "tobin", "name": "Tobin", "x": -8, "z": 3, "color": "#4a7fd9", "line": "My glowshards scattered in the storm. Could you find them?" },
    { "id": "ulla", "name": "Ulla", "x": 10, "z": 8, "color": "#9b59b6", "line": "Thornlings keep trampling my garden. Chase them off!" },
    { "id": "pell", "name": "Pell", "x": 52, "z": -40, "color": "#e0a526", "line": "The old beacon on the hill has gone dark." },
    { "id": "rook", "name": "Rook", "x": -55, "z": 35, "color": "#2e9d8f", "line": "I fish here on the west shore. It gets lonely." },
    { "id": "wen", "name": "Wen", "x": -30, "z": -55, "color": "#c2557f", "line": "Seeds for the orchard, please. Rook has a spare sack." }
  ],
  "tasks": [
    { "type": "deliver", "giver": "mira", "to": "rook", "text": "Take Mira's bread to Rook on the west shore" },
    { "type": "gather", "giver": "tobin", "count": 6, "text": "Find 6 glowshards for Tobin" },
    { "type": "defeat", "giver": "ulla", "count": 6, "text": "Chase off 6 thornlings for Ulla" },
    { "type": "beacon", "giver": "pell", "x": 40, "z": -62, "text": "Light the hill beacon for Pell" },
    { "type": "deliver", "giver": "rook", "to": "wen", "text": "Bring Rook's seed sack to Wen" },
    { "type": "gather", "giver": "wen", "count": 5, "text": "Gather 5 glowshards for Wen's orchard" }
  ]
}
```

## Add a level

1. Copy a level to `levels/<new-id>.json` and set `id` to `<new-id>`.
2. Run `node tools/validate-level.mjs levels/<new-id>.json` until it prints `ok`.
3. Add `{ "id": "<new-id>", "name": "..." }` to `levels/index.json` where it should appear.
4. Run `npm run build` (it copies `levels/` into `dist/levels/`), or copy the file into
   `dist/levels/` directly: levels need no rebuild of the code.
