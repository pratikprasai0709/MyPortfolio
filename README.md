# Pratik Prasai Portfolio

The portfolio is a React app with a Node.js/Express API and MongoDB storage. The public site remains available at `/`; the private admin workspace is at `/admin`.

## Local setup

1. Install Node.js 20 or newer, then install dependencies with `npm install`.
2. Create a MongoDB database (MongoDB Atlas or a local MongoDB instance) and copy `.env.example` to `.env`. Fill in `MONGODB_URI` and `ADMIN_EMAIL`.
3. Generate the password hash in an interactive terminal with `npm run admin:hash-password`, then copy the result to `ADMIN_PASSWORD_HASH` in `.env`.
4. Generate a unique session key with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` and set it as `JWT_SECRET` in `.env`.
5. Add the existing featured project to the database with `npm run seed:projects`.
6. Start the React site and API together with `npm start`. Open `http://localhost:3000`; the admin page is at `http://localhost:3000/admin`.

The API runs on port 5000 locally and Create React App proxies `/api` requests to it. Do not commit `.env` or place database credentials in React environment variables.

## Vercel deployment

The API is exposed as a Vercel Node.js Function from `api/[...path].js`; the same Express app runs locally from `backend/local.js`. In the Vercel project settings, add `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, and `JWT_SECRET` for Production and any Preview environments you use. Redeploy after adding or changing these variables. The database password, admin password hash, and session secret are server-only variables; do not prefix them with `REACT_APP_`.

Create a MongoDB database user with access limited to this portfolio database. Configure the database network rules so Vercel Functions can reach the cluster, then run `npm run seed:projects` once using the production `MONGODB_URI` to place the current featured project in the database before the first deployment with a working database connection. The hard-coded featured project remains as a fallback while the API is unavailable; a configured but empty database returns an empty projects list.

## Admin workspace

After setting the environment variables and redeploying, sign in at `/admin`. The dashboard can add, edit, publish, unpublish, and remove projects; review, mark, archive, and delete contact messages; and show project and inbox counts. Project images can be uploaded as JPEG, PNG, or WebP files (they are resized and stored with the project in MongoDB), or supplied as HTTPS links or paths to files in `public/`. Uploads accept source files up to 20 MB and compress them to under 900 KB before saving.

The public contact form stores messages in MongoDB and can email a notification through Resend. Set `RESEND_API_KEY` and a `CONTACT_FROM_EMAIL` address verified with Resend; `CONTACT_TO_EMAIL` is optional and defaults to `ADMIN_EMAIL`. Add these variables to both local `.env` and Vercel, then redeploy. A mail-provider error does not discard the database message. Login and contact submission are rate limited, sessions use an HTTP-only, same-site cookie, and there is no public admin registration endpoint.

## API routes

- `GET /api/health` — API and database status
- `GET /api/projects` — published projects for the public site
- `POST /api/contact` — save a contact message
- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` — admin session
- `/api/admin/summary`, `/api/admin/projects`, `/api/admin/messages` — authenticated admin data and CRUD routes

Run `npm run build` to build the public React site and `npm test -- --watchAll=false` to run the frontend tests.
