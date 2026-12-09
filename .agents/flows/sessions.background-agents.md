## sessions.background-agents: Watch and stop a background job

- Starts as: paired, with data; a background job running (an extraction or a plugin worker)
- Surface: the sidebar's Background agents
- Reader: browser
- Code folders: `components/activity-dock.tsx`, `app/api/activity/`, `app/api/jobs/`, `src/server/jobs.ts`
- Steps:
  1. Find Background agents in the sidebar (`activity-section`; it is always shown, with no toggle).
  2. Read the running job's row: its kind, session title, cost and time.
  3. Press its End button (`activity-abort`, named "End <kind> in <title>"); there is no Stop.
- Done when: the running job with its cost; End removes it from the section
