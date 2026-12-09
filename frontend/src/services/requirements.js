import { supabase } from "../lib/supabaseClient";

const TABLE = "requirements";
const COLUMNS = "id, title, description, status, created_at, updated_at";

export async function listRequirements() {
  const { data, error } = await supabase
    .from(TABLE)
    .select(COLUMNS)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function getRequirement(id) {
  const { data, error } = await supabase
    .from(TABLE)
    .select(COLUMNS)
    .eq("id", id)
    .single();

  if (error) throw error;
  return data;
}

export async function createRequirement({ title, description }) {
  const { data, error } = await supabase
    .from(TABLE)
    .insert({ title, description })
    .select(COLUMNS)
    .single();

  if (error) throw error;
  return data;
}

export async function updateRequirement(id, { title, description }) {
  const { data, error } = await supabase
    .from(TABLE)
    .update({ title, description })
    .eq("id", id)
    .select(COLUMNS)
    .single();

  if (error) throw error;
  return data;
}

export async function deleteRequirement(id) {
  const { error } = await supabase.from(TABLE).delete().eq("id", id);
  if (error) throw error;
}

export async function countRequirements() {
  const { count, error } = await supabase
    .from(TABLE)
    .select("id", { count: "exact", head: true });

  if (error) throw error;
  return count ?? 0;
}
