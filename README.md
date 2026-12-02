# SQL Steps

See how a SQL query actually runs, one clause at a time.

**Live:** https://rolt-c.github.io/sql-steps/

You write `SELECT` first, but the database runs it almost last. SQL Steps takes a real query and plays it back in the order the database runs it, showing the table after every step:

`FROM → JOIN → WHERE → GROUP BY → HAVING → SELECT → ORDER BY → LIMIT`

At each step you can see which rows are kept, which are dropped (struck through), and how rows are put into groups.

## What it teaches

- Why `WHERE` can't use an alias from `SELECT`, but `ORDER BY` can
- What a `JOIN` does to the row count, and how `LEFT JOIN` fills in `NULL`
- Why `WHERE city <> 'Riyadh'` silently drops rows where `city` is `NULL`
- The difference between `WHERE` (filters rows) and `HAVING` (filters groups)
- That `LIMIT` only cuts the finished list

## Features

- Type any `SELECT` query, or start from 7 examples
- Real SQLite running in the browser, so results are exact
- Friendly error messages that point to the step where the query broke
- Share a query with **Copy link**
- Works on phone and desktop, light and dark mode
- Keyboard: `Ctrl + Enter` to run, `←` `→` to move between steps

## How it works

The page loads SQLite compiled to WebAssembly ([sql.js](https://github.com/sql-js/sql.js)) and a small sample database (`students`, `courses`, `enrollments`).

When you run a query, the app splits it into its clauses and runs a separate query for each step, building up the original query piece by piece:

| Step | Query that runs |
|---|---|
| FROM | `SELECT * FROM <first table>` |
| JOIN | the FROM clause up to each JOIN |
| WHERE | every row, plus a flag showing whether the condition was true |
| GROUP BY | the kept rows, sorted and labelled by group |
| HAVING | one row per group, plus a pass/fail flag |
| SELECT / ORDER BY / LIMIT | the query itself, with each clause added in turn |

No server and no build step. It's plain HTML, CSS and JavaScript.

## Run it locally

Any static file server works, for example:

```
python -m http.server
```

Then open http://localhost:8000.

## Built with

HTML, CSS, JavaScript and [sql.js](https://github.com/sql-js/sql.js) (MIT license).
