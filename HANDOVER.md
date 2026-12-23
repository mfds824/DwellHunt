# Handover: time zone features

Written 23 December 2026. Read this and `AGENTS.md` first, then continue from "What is left".

## Where things stand

- The time zone features are built, tested and approved by the owner. The owner also agreed to release them. **None of it is live yet.**
- Tests on this exact copy: 490 of 490 pass.
- What was built: the enquiry form on agents' listings finds the buyer's time zone (the buyer can change it); the agent sees Sri Lanka time and the buyer's time in Telegram, email and the dashboard; "Send 3 times" prepares a WhatsApp message with up to three of the agent's free times. The agent sends it; nothing is booked.

## Branches

| Branch | What it holds |
|---|---|
| `work/time-zone-backend` | Apps Script, Worker and tests (this folder) |
| `work/time-zone-site` | The website, one commit on top of the live site |
| `main` | The live website (GitHub Pages). **A push here changes the live site at once.** |

These are snapshots of the code only. Plans, research notes, the unreleased agency page and the unfinished video room stay on the owner's own laptop.

## Set up on another computer

```
git clone https://github.com/mfds824/DwellHunt.git
cd DwellHunt
git checkout work/time-zone-backend
git worktree add workflows/.wrangler/site-agents origin/work/time-zone-site
cd workflows
npm install
npm test
```

The tests read the website from `workflows/.wrangler/site-agents`, so the worktree step is needed.

## What is left, in this order

1. **Apps Script.** Changed files: `Leads.gs`, `Agents.gs`, `AgentLeads.gs`, `AgentTelegram.gs`, `AgentReminders.gs`, `AgentTimes.gs`, `AgentViewings.gs`. First compare the live project with this branch before the change, so nothing newer is overwritten. Then the owner publishes it: Manage deployments, pencil, New version. Never run `clasp deploy`.
2. **Worker.** From `workflows`, always with `--env production`. Needs the owner's Cloudflare sign-in. Do not add the video room.
3. **Website.** Check that `origin/main` is still `9d4f01b`, then move `main` to `work/time-zone-site`. Look at the live page afterwards.
4. **One real test** by the owner: send an enquiry on an agent's listing with London chosen as the time zone, then check the Telegram alert and "Send 3 times".

Each release step needs the owner's yes in chat. If the Google or Cloudflare sign-in is not available on this computer, stop before step 1: the three parts belong together.

## Rules

- This repository is public. Never commit keys, phone numbers, email addresses, plans or research notes.
- No live bookings, enquiries or messages without the owner's yes.
- DwellHunt never handles money, contracts or ownership transfer.
- Site text is short, plain English with no invented facts.
