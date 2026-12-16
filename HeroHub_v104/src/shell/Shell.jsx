// The React shell: sign-in state and the router around every React page. Legacy screens are not inside it; they
// stay in index.html and the shell draws nothing while one of them is showing.
import React from 'react';
import { RouterProvider } from 'react-router';
import { AuthProvider } from './AuthContext.jsx';
import { getRouter } from './router.jsx';

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.warn('Hero HQ: the React shell hit an error; the rest of the app keeps running', error); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function Shell() {
  return (
    <Guard>
      <AuthProvider>
        <RouterProvider router={getRouter()} />
      </AuthProvider>
    </Guard>
  );
}
