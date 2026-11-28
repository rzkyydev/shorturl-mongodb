<div align="center">

# Shorturl MongoDB

**A small, fast, self-hosted URL shortener with a hidden admin page.**

![Node.js](https://img.shields.io/badge/node.js-6DA55F?style=for-the-badge&logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/express.js-%23404d59.svg?style=for-the-badge&logo=express&logoColor=%2361DAFB)
![MongoDB](https://img.shields.io/badge/MongoDB-%234ea94b.svg?style=for-the-badge&logo=mongodb&logoColor=white)
![Mongoose](https://img.shields.io/badge/mongoose-880000?style=for-the-badge&logo=mongoose&logoColor=white)

![Stars](https://img.shields.io/github/stars/rzkyydev/shorturl-mongodb?style=flat-square&logo=github)
![Forks](https://img.shields.io/github/forks/rzkyydev/shorturl-mongodb?style=flat-square&logo=github)
![Last commit](https://img.shields.io/github/last-commit/rzkyydev/shorturl-mongodb?style=flat-square)
![Node version](https://img.shields.io/badge/node-%3E%3D18-brightgreen?style=flat-square)

[Features](#features) · [Quick start](#getting-started) · [API](#api) · [Deploy](#deployment) · [Security](#security)

</div>

---

## Features

- Shorten any `http://` or `https://` link with a random 7-character code
- Custom aliases (3-32 characters: letters, digits, `-`, `_`)
- Click counter on every redirect
- Hidden admin page on a secret path, protected by a password
- Rate limiting on link creation and on admin requests
- Light and dark mode that follows the device setting
- No build step, no frontend framework, only 3 dependencies

## Tech Stack

| Part | Choice |
| --- | --- |
| Runtime | Node.js 18 or newer |
| Server | Express 5 |
| Database | MongoDB via Mongoose 8 |
| Config | dotenv |
| Frontend | Plain HTML, CSS and JavaScript |

## Project Structure

```
shorturl-mongodb/
├── app.js              Server, routes and data model
├── public/
│   └── index.html      Public page (create a short link)
├── private/
│   └── admin.html      Admin page, served only on the secret path
├── .env.example        Environment variable template
└── package.json
```

> `private/` sits outside `public/`, so the admin page can never be reached as a static file.

## How It Works

```mermaid
flowchart LR
    A[Visitor] -->|POST /api/links| B(Express)
    B -->|validate + save| C[(MongoDB)]
    D[Anyone] -->|GET /code| B
    B -->|find + clicks +1| C
    B -->|302 redirect| E[Original URL]
    F[Admin] -->|/ADMIN_PATH + password| B
```

## Getting Started

### Requirements

- Node.js 18 or newer
- A MongoDB instance (local, Docker or MongoDB Atlas)

### Install

```bash
git clone https://github.com/rzkyydev/shorturl-mongodb
cd shorturl-mongodb
npm install
cp .env.example .env
```

Edit `.env` (see below), then start the server:

```bash
npm start
```

The app runs on `http://localhost:3000` by default.

## Environment Variables

| Variable | Required | Description |
| --- | :---: | --- |
| `MONGO_URI` | Yes | MongoDB connection string, e.g. `mongodb://127.0.0.1:27017/shorturl` |
| `ADMIN_PASSWORD` | Yes | Password for the admin page. Use a long one. |
| `ADMIN_PATH` | Yes | Secret URL path of the admin page. 8-64 characters: letters, digits, `-` or `_`. |
| `BASE_URL` | No | Public origin used when building short links, e.g. `https://sho.rt`. Defaults to the host of the request. |
| `PORT` | No | Port to listen on. Defaults to `3000`. |

The server refuses to start if `MONGO_URI`, `ADMIN_PASSWORD` or a valid `ADMIN_PATH` is missing.

## Usage

**Create a link.** Open the home page, paste a long URL, optionally type an alias and press the button. The short link appears with a copy button.

**Open a link.** Visiting `/<code>` redirects to the original URL with HTTP 302 and adds one to its click counter. An unknown code shows the home page with a "not found" message and a 404 status.

**Manage links.** Open `https://your-domain/<ADMIN_PATH>`, enter `ADMIN_PASSWORD`, and you get the 200 newest links with their click counts and a delete button. The password is kept in `sessionStorage`, so it is forgotten when the tab is closed.

The admin page is not linked from anywhere, is marked `noindex`, and its API answers 404 when the password is wrong, so it does not reveal that it exists. Keep `ADMIN_PATH` secret.

## API

All request and response bodies are JSON. Error messages are in Indonesian, matching the UI.

<details>
<summary><b>POST</b> <code>/api/links</code> — create a short link</summary>

<br>

Public. Limited to 20 requests per minute per IP.

| Field | Type | Description |
| --- | --- | --- |
| `url` | string | Required. Must start with `http://` or `https://`. |
| `custom` | string | Optional alias. |

```bash
curl -X POST http://localhost:3000/api/links \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/a/very/long/path","custom":"docs"}'
```

Response `201`:

```json
{
  "id": "docs",
  "url": "https://example.com/a/very/long/path",
  "short": "http://localhost:3000/docs"
}
```

| Status | Reason |
| --- | --- |
| 400 | Invalid URL, invalid or reserved alias, or the URL points to this site itself |
| 409 | Alias already taken |
| 429 | Rate limit exceeded |

</details>

<details>
<summary><b>GET</b> <code>/:code</code> — redirect</summary>

<br>

Redirects (302) to the original URL and counts the click.

</details>

<details>
<summary><b>GET</b> <code>/&lt;ADMIN_PATH&gt;/links</code> — list links (admin)</summary>

<br>

Returns the 200 newest links. Requires the header `x-admin-key: <ADMIN_PASSWORD>`.

```bash
curl http://localhost:3000/<ADMIN_PATH>/links -H "x-admin-key: your-password"
```

Response `200`:

```json
[
  {
    "_id": "docs",
    "url": "https://example.com/a/very/long/path",
    "clicks": 12,
    "createdAt": "2026-11-29T10:00:00.000Z"
  }
]
```

</details>

<details>
<summary><b>DELETE</b> <code>/&lt;ADMIN_PATH&gt;/links/:code</code> — delete a link (admin)</summary>

<br>

Requires the same `x-admin-key` header. Returns `{ "ok": true }`, or 404 if the code does not exist.

</details>

> Admin routes are limited to 10 requests per minute per IP. A wrong password returns 404.

## Behaviour Notes

- **Codes:** 7 random characters from an alphabet without look-alike characters (no `l`, `I`, `0`, `O`, `1`). The code is the document `_id`, so MongoDB enforces uniqueness. On a collision the server retries up to 5 times.
- **Reserved aliases:** `api`, `index`, `favicon`, `robots` and your `ADMIN_PATH` cannot be used as aliases.
- **Redirect loops:** links that point to the shortener's own host are rejected.
- **302 instead of 301:** browsers do not cache the redirect, so every click reaches the server and is counted.
- **Proxy:** `trust proxy` is set to `1`, so the app expects to run behind one reverse proxy (Nginx, Caddy, a platform router). Set `BASE_URL` if the public domain differs from the host the app sees.

## Deployment

Any host that runs Node.js 18+ works. Typical steps:

1. Provide the environment variables from the table above.
2. Run `npm install --omit=dev` and `npm start`.
3. Put the app behind HTTPS. The admin password travels in a request header, so do not use the admin page over plain HTTP.

`app.js` exports the Express app and only calls `listen` when run directly, which makes it usable as a serverless handler. Serverless platforms such as Vercel still need their own routing config, which this repo does not include.

## Security

- Never commit `.env`. It is already in `.gitignore`.
- The rate limiter is in memory. It resets on restart and is not shared between several server instances. Use a shared store such as Redis if you scale out.
- If an older version of this project stored a password in `app.js`, that password still exists in the Git history. Change it.
- Anyone can create links, so consider blocking abuse with a firewall or a reverse proxy if the site is public.

## Contributing

1. Fork the repository
2. Create a branch: `git checkout -b feat/my-change`
3. Commit your changes and push the branch
4. Open a Pull Request

## Thanks to

[![GitHub](https://img.shields.io/badge/rzkyydev-%23121011.svg?style=for-the-badge&logo=github&logoColor=white)](https://github.com/rzkyydev)
[![GitHub](https://img.shields.io/badge/zennn08-%23121011.svg?style=for-the-badge&logo=github&logoColor=white)](https://github.com/zennn08)
[![MongoDB](https://img.shields.io/badge/MongoDB-%23121011.svg?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)

<div align="center">

If this project helps you, consider giving it a star

</div>
