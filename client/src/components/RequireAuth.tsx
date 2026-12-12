import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../services/authService';
import { SpinnerIcon } from './icons';

const RequireAuth = ({ children }: { children: React.ReactNode }) => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-ink-secondary">
        <SpinnerIcon className="mr-2 h-4 w-4 text-ink-muted" />
        <span>Loading</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};

export default RequireAuth;
