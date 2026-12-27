import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from './shell.jsx';

export const router = createBrowserRouter([
  { path: '/', element: <AppShell /> },
  { path: '/matches/:id', element: <AppShell /> },
  { path: '*', element: <AppShell /> },
]);
