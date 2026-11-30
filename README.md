# ORBITAL PUBLISHING API deployment branch

This branch is isolated for the ORBITAL PUBLISHING Node API service. It is not the main branch used by the public OXF static website.

Render settings: Node runtime, build command `npm test`, start command `npm start`, Node 22 or newer. The API is implemented in `server.js`; no third-party npm dependencies are required.

Required server-only environment variables and release gates are documented in `publishing-api/README.md`. Keep checkout disabled until sandbox tests, merchant approval, live configuration and product file checks are complete.
