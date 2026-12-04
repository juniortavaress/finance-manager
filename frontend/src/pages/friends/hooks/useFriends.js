// Hook que carrega amigos, grupos e pendências da área de Amigos.
// Usado por:
//   - pages/friends/friend-detail/FriendDetail.jsx
//   - pages/friends/group-detail/GroupDetail.jsx
//   - pages/friends/overview/FriendsOverview.jsx

import { useFetch } from '../../../shared/hooks/useFetch';
import { friendsApi } from '../../../api/resources';

export function useFriends() {
  const { data, loading, initialLoading, error, reload } = useFetch((signal) => friendsApi.list(signal), [], {
    cacheKey: 'friends',
  });
  return { friends: data?.friends || [], loading, initialLoading, error, reload };
}
