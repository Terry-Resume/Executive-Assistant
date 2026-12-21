# Assistant

**Live: [terry-resume.github.io/Executive-Assistant](https://terry-resume.github.io/Executive-Assistant/)**

Action items and meeting notes in one place. Type or dictate notes, then pull out the follow-ups: each suggestion shows the sentence it came from, the owner and date it found, and how confident the rules are.

Built with React and Vite. All people, games and numbers are fictional.

## The problem

Follow-ups agreed in a meeting live in someone's notes and are forgotten by Friday. Turning notes into owned, dated tasks is tedious, so it often doesn't happen.

## Who it's for

The founder and leads who run the studio, lead and team syncs.

## Key product decisions

- **Suggest, don't add.** "Pull out follow-ups" lists candidates from a note; nothing becomes an action item until a person chooses Add.
- **Show the evidence.** Each suggestion quotes the sentence it came from, says why it was picked (action words, a roster name, a date) and rates its confidence, so a wrong guess is easy to spot.
- **Statements are not tasks.** "Anselm is the single point of failure" is a risk, not a follow-up, and is skipped.
- **Honest about how it works.** The Ask panel and the follow-up finder follow written rules, and both say so.

## What I left out

- A language model. The published site has no server to hold a key. The chat already uses a tool-calling loop, so a model can replace the rules later without changing the screens.

## How I'd measure it

- Share of suggestions added rather than skipped, by confidence level.
- Action items created per meeting note.
- Overdue action items per week.

## What it shares

- Upcoming meetings come from Calendar
- Follow-ups from Legal and People arrive here
- Action items show on the People dashboard and in Analytics

The assistant is rule-based: it matches wording, dates and roster names. The published site has no server to hold a model key.

## How the apps share data

This is one of twelve apps for Lantern Row Games, a fictional studio. They are all published under one address, so they share storage in the visitor’s browser. `studio/` answers `fetch('/api/…')` calls from that storage and tells every open tab when something changes. There is no server and no sign-in. Each visitor has their own copy of the data, and “Reset sample data” in the app menu restores the original.

Every repository carries the same `studio/` folder, so a change to it needs copying to the other eleven.

The twelve apps, with the repository each one lives in:

| App | Repository | What it does |
| --- | --- | --- |
| [Projects](https://terry-resume.github.io/PM-Tool/) | `PM-Tool` | Roadmap, Gantt, sprints, burndown and project health |
| [Calendar](https://terry-resume.github.io/Calendar-Scheduler/) | `Calendar-Scheduler` | Meetings, availability and time-zone-aware booking |
| [Documents](https://terry-resume.github.io/Document-Repo/) | `Document-Repo` | Design docs, policies and templates with a naming rule |
| [People](https://terry-resume.github.io/HR-Tool/) | `HR-Tool` | Roster, hiring, onboarding, agreements and compliance |
| **Assistant** (this app) | `Executive-Assistant` | Action items, and follow-ups pulled from meeting notes |
| [Job search](https://terry-resume.github.io/Job-Agent/) | `Job-Agent` | The candidate side of hiring: openings scored against a profile |
| [Video](https://terry-resume.github.io/Video-Editor/) | `Video-Editor` | Edit plans, clips and captions from a transcript |
| [Social](https://terry-resume.github.io/Social-Media-Dash/) | `Social-Media-Dash` | Content pipeline, schedule and reach |
| [Finance](https://terry-resume.github.io/burnrate-finance/) | `burnrate-finance` | Burn, runway, budget against actual, and what-if runway |
| [Analytics](https://terry-resume.github.io/prism-analytics/) | `prism-analytics` | Self-serve charts and reports |
| [AI quality](https://terry-resume.github.io/PRD/) | `PRD` | Tests and a ship gate for AI features |
| [Legal](https://terry-resume.github.io/Legal-Agent/) | `Legal-Agent` | A wording checklist for studio agreements |

Open any app and choose **How these apps connect** in the top bar for a three-step tour.

## Run it

```bash
npm install
npm run dev
npm test
npm run build
```

Run on its own, an app works with its own copy of the sample data. Pushing to `main` publishes the site through GitHub Actions.
