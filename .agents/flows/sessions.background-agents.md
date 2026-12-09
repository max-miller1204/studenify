## sessions.background-agents: Watch and stop a background job

- Starts as: paired, with data; a background job running (an extraction or a plugin worker)
- Surface: the sidebar's Background agents
- Reader: browser
- Code folders: `components/activity-dock.tsx`, `app/api/activity/`, `app/api/jobs/`, `src/server/jobs.ts`
- Steps:
  1. Open Background agents in the sidebar.
  2. Read the running job.
  3. Press Stop on it.
- Done when: the running job with its cost; Stop ends it
