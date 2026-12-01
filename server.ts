import express from 'express';
import apiApp from './api-app';

// Entry point reconhecido pela Vercel para executar a aplicação Express.
const app = express();
app.use(apiApp);

export default app;
