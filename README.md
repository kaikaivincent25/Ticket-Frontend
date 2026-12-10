# FlowPass web app

FlowPass is a React + Vite application for event discovery, registration, QR check-ins, and organizer workspaces.

## Account setup

- **Visitors** use Supabase Phone Auth and a one-time SMS code to discover events, check in, join service queues, and track registrations. They can update their profile, manage private documents, review consent history, and explicitly choose which event form responses to share.
- **Organizers** use email and password to create organizations, publish events, share registration links, and manage event teams.

Choose the matching path during signup. Account type is set at signup and cannot be changed by editing the profile. Organizers who also want to attend events can use a visitor account for attendee activity.

Before testing the visitor flow, enable **Phone** under Supabase Authentication > Providers and configure an SMS provider. Enter phone numbers in international format, for example `+254700000000`.

## Deployment

Deploy with the project root set to `frontend/`. Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_API_URL` in the Vercel Production environment. `VITE_API_URL` must be the public Render API URL; the application does not fall back to a local API.

Use `npm run build` to create the production bundle and `npm run lint` to check the frontend.
