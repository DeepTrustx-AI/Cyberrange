import { useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Workspace } from '../../components/k8sWorkshop/Workspace';
import { platformSeat } from '../../components/k8sWorkshop/platformSeat';
import { useAuth } from '../../context';
import { useTheme } from '../../context/ThemeContext';
import { parseAssignmentId } from '../../features/liveK8s/client';

// The Kubernetes Workshop: one CyberRange lab with its 24 labs inside it as modules.
export function KubernetesWorkshopPage() {
  const { apiFetch } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const assignmentId = parseAssignmentId(params.get('assignment_id'));
  const client = useMemo(() => platformSeat(apiFetch, assignmentId), [apiFetch, assignmentId]);
  const remember = useCallback((id: string) => {
    setParams((now) => {
      const next = new URLSearchParams(now);
      next.set('module', id);
      return next;
    }, { replace: true });
  }, [setParams]);

  return (
    <Workspace
      client={client}
      dark={theme === 'dark'}
      onToggleTheme={() => void toggleTheme()}
      onLeave={() => navigate('/labs')}
      moduleId={params.get('module') ?? undefined}
      onModule={remember}
    />
  );
}
