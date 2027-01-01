# editorial-scheduler

Plan local editorial calendar slots from a JSON file. The command reads one input document, assigns at most one ready item to each channel on each open day, and writes a plan. It does not publish posts, contact external services, or change the input file.

Times are local `HH:mm` values from the configuration. The planner treats those clock times as calendar labels and does not convert them through the process timezone.

Requires Node.js 22 or newer. The package is ESM and has no runtime dependencies.

## Screenshot

![Editorial Scheduler plan for the example calendar](docs/screenshots/editorial-scheduler.png)

Captured from the included calendar example.

## Install

```sh
npm install
node bin/plan.mjs examples/calendar.json --format json
```

A packed tarball can be installed in an empty directory:

```sh
npm pack
mkdir /tmp/editorial-scheduler-demo
cd /tmp/editorial-scheduler-demo
npm install /path/to/editorial-scheduler-0.1.0.tgz
npx editorial-scheduler node_modules/editorial-scheduler/examples/calendar.json --format json
```

The published command name is `editorial-scheduler`. From a source checkout, `node bin/plan.mjs` runs the same CLI.

## Usage

```sh
editorial-scheduler INPUT --format json
editorial-scheduler INPUT --format csv
```

JSON output is the full plan: `scheduled`, `overflow`, `skipped`, and `remainingDailyCapacity`. CSV lists every item ID with `status`, `channel`, `date`, `time`, and `reason`. Results go to stdout. Errors go to stderr.

### Exit codes

- `0`: every eligible `ready` item was scheduled
- `1`: at least one eligible item overflowed
- `2`: the input file is missing or invalid

## Configuration

Dates use `YYYY-MM-DD`. The `from` and `to` range is inclusive. Optional `closedDays` produce no slots.

```json
{
  "from": "2026-03-02",
  "to": "2026-03-08",
  "dailyCap": 2,
  "closedDays": ["2026-03-05"],
  "channels": [
    { "id": "harbor-news", "group": "desk-north", "times": ["09:00", "15:00"] }
  ],
  "items": [
    {
      "id": "harbor-spring-open",
      "channel": "harbor-news",
      "status": "ready",
      "priority": 3
    }
  ]
}
```

Each channel needs an `id`, a `group`, and one or more local `times`. Duplicate times on the same channel are dropped. Channels may set an optional `weeklyCap`, which resets on a new ISO week.

Each item needs an `id`, `channel`, `status`, and `priority`. Optional fields are `earliest`, `latest`, and `featured`. Only `ready` items are planned. `paused` and `rejected` items appear in `skipped`.

Invalid dates, times such as `25:00`, duplicate IDs, reversed ranges, and unknown channels are rejected.

## Capacity rules

A slot is accepted only when all of these checks pass:

- the day still has remaining `dailyCap`
- the channel has no item yet that day
- a featured item is not already placed that day
- no other channel in the same group already uses that hour
- the channel is still under its optional `weeklyCap`

`09:00` and `09:45` share hour `09`. If two channels in one group both offer those times, the later channel must use another hour such as `10:00`. Other groups are unaffected. Counters change only after a slot is accepted.

## Greedy algorithm

Eligible items are sorted by the earliest `latest` date, then by higher `priority`, then by `id`. A missing `latest` uses the plan `to` date.

For each item in that order, the planner walks open days from `from` to `to` and then that channel's unique times in ascending order. It keeps the first slot that stays inside `earliest`/`latest` and passes every capacity check. The algorithm does not backtrack.

If an item window ends before `from`, overflow reason is `window_expired`. If two eligible items compete for one slot, the nearer deadline is scheduled first.

## Example week

[`examples/calendar.json`](examples/calendar.json) is a synthetic week for three fictional channels:

- `harbor-news` and `meadow-notes` share `desk-north`
- `cedar-letters` uses `desk-south`
- `dailyCap` is 2, so 2026-03-02 is a limited day
- 2026-03-05 is closed
- `meadow-seed-guide` has a seasonal window from 2026-03-03 through 2026-03-04

That example exits `0`. [`examples/overflow.json`](examples/overflow.json) has two ready items and one slot; the nearer deadline is scheduled and the command exits `1`. [`examples/expected.csv`](examples/expected.csv) is the CSV for that overflow run.

## Tests

```sh
npm test
```

## License

MIT. See [LICENSE](LICENSE).
