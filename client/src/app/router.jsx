import { createBrowserRouter } from 'react-router-dom';
import { Admin, AuthPage, Home, Layout, NotFound, Profile } from './pages.jsx';
import { MatchCentre } from './match-centre.jsx';

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/matches/:id', element: <MatchCentre /> },
      { path: '/login', element: <AuthPage key="login" /> },
      { path: '/signup', element: <AuthPage key="signup" signup /> },
      { path: '/profile', element: <Profile /> },
      { path: '/admin', element: <Admin /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
