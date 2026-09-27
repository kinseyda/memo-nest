# MemoNest

## User Overview

MemoNest is a journaling app for the web and Android / iOS. It is self-hostable,
or usable entirely on mobile without a server.

The primary goal of MemoNest is to balance convenience and data quality. Many
journaling / mood tracking apps are restrictive of formats, provide limited
export options, or are closed-source. MemoNest is designed to be flexible, open,
extensible, and private. MemoNest will give you your data back in a usable
format, and your data is accessible at all times in a standard format (JSON) on
your device. MemoNest provides simple data views, but the expected use case is
to export your data and analyze it with your own tools.

MemoNest employs a fully structured journaling format. What this means is that
the user can define their own schema for journal entries, and so the form you
are presented with when creating a new entry is based on your schema. There are
two main types of form:

- **Daily** - A single form for each day. Pressing "New Entry" will open the
  same form for the whole day, and you can continue to modify it as the day
  progresses. This is useful for data that you want to update and then confirm
  at the end of the day, such as an overall mood, a summary of the day, whether
  or not you exercised, or the weather.
- **Quick** - A form that can be submitted multiple times per day. Each
  submission is a separate entry, assigned to the day it was submitted. This is
  useful for data where the time of day is important, such as meals, workout
  sessions, symptoms, or mood changes.

## Documentation

- **[Documentation home](https://kinseyda.github.io/memo-nest/)** — overview, features, and tech stack
- **[Getting Started](https://kinseyda.github.io/memo-nest/getting-started/)** — run the app, sign in, and configure a journal
- **[Architecture](https://kinseyda.github.io/memo-nest/architecture/)** — storage, sync protocol, and auth model
- **[API](https://kinseyda.github.io/memo-nest/api/)** — the tRPC API plus the generated OpenAPI specification
- **[Development](https://kinseyda.github.io/memo-nest/development/)** — build, test, and extend the codebase

## License

GNU General Public License v3.0.
