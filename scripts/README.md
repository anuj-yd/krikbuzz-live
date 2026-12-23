# Infrastructure Scripts

Executable connection checks live in `server/scripts` because they import the server's validated configuration and installed Mongoose/Redis dependencies directly.

Run them through the root commands:

```bash
npm run check:connections
npm run check:mongo
npm run check:redis
```

Future repository-wide seed, migration, and load-test launchers belong in this directory. Match seeding and load testing are intentionally outside Phase 1.
