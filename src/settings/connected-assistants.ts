// The assistants a user connected to Benchbite, such as Claude or ChatGPT (#849): each a grant of
// Supabase Auth's OAuth server (ADR 0205), which the user lists and revokes from the app.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

export const CONNECTED_ASSISTANTS_KEY = ['settings', 'connected-assistants'];

/** An assistant the user connected, by its client's id. */
export type ConnectedAssistant = {
  clientId: string;
  name: string;
  connectedAt: Date;
};

/** The user's connected assistants, the latest first. */
export function useConnectedAssistants() {
  return useQuery({
    queryKey: CONNECTED_ASSISTANTS_KEY,
    queryFn: async (): Promise<ConnectedAssistant[]> => {
      const { data, error } = await supabase.auth.oauth.listGrants();
      if (error) throw error;
      return data
        .map((grant) => ({
          clientId: grant.client.id,
          name: grant.client.name,
          connectedAt: new Date(grant.granted_at),
        }))
        .sort((a, b) => b.connectedAt.getTime() - a.connectedAt.getTime());
    },
  });
}

/**
 * Disconnects an assistant: Auth revokes its grant, ends its sessions and its refresh tokens. An
 * access token it holds already keeps working until it expires, within the hour (`jwt_expiry`),
 * as the API checks only its signature; the sheet says so (ADR 0212). What it logged stays.
 */
export function useDisconnectAssistant() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not disconnect an assistant' },
    mutationFn: async (clientId: string) => {
      const { error } = await supabase.auth.oauth.revokeGrant({ clientId });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: CONNECTED_ASSISTANTS_KEY }),
  });
}
