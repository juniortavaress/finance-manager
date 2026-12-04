import { useFetch } from '../../../shared/hooks/useFetch';
import { friendsApi } from '../../../api/resources';

export function useFriends() {
  const { data, loading, initialLoading, error, reload } = useFetch((signal) => friendsApi.list(signal), [], {
    cacheKey: 'friends',
  });
  return { friends: data?.friends || [], loading, initialLoading, error, reload };
}
