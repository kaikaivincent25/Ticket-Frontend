# React + Vite

## Authentication setup

FlowPass has two account roles with different workspaces:

- **Visitors** use Supabase Phone Auth: they enter a phone number, receive a one-time SMS code, and continue without creating a password. They discover events, check in, join service queues, and track registrations.
- **Organizers** create an account with email and password. They create organizations, publish events, share registration links, and manage event teams.

Choose the matching path on the landing page. Account type is set at signup and cannot be changed by editing the profile. Organizers who also want to attend events can use the visitor account path for attendee activity.

Before testing the visitor flow, enable **Phone** under Supabase Authentication > Providers and configure an SMS provider. Phone numbers should be entered in international format, for example `+254700000000`.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
