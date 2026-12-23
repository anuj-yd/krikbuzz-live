import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from './shell.jsx';

export const router = createBrowserRouter([
  { path: '/', element: <AppShell /> },
]);
