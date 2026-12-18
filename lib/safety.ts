import { supabase } from './supabase';

export async function getBlockedUserIds(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('blocks')
    .select('blocked_id')
    .eq('blocker_id', userId);

  if (error) return new Set();
  return new Set((data || []).map((row) => row.blocked_id));
}

export async function unblockUser(blockerId: string, blockedId: string) {
  const { error } = await supabase
    .from('blocks')
    .delete()
    .eq('blocker_id', blockerId)
    .eq('blocked_id', blockedId);
  if (error) throw error;
}

export async function deleteMyAccount(userId: string) {
  const { data: files } = await supabase.storage.from('avatars').list(userId);
  if (files && files.length > 0) {
    const paths = files.map((f) => `${userId}/${f.name}`);
    await supabase.storage.from('avatars').remove(paths);
  }

  const { error: fnError } = await supabase.functions.invoke('delete-account');
  if (fnError) {
    const { error: profileErr } = await supabase
      .from('profiles')
      .delete()
      .eq('id', userId);
    if (profileErr) throw profileErr;
  }

  await supabase.auth.signOut();
}