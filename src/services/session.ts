export function clearSession() {
  if (typeof localStorage === "undefined") return;

  for (const key of ["access_token", "refresh_token", "user_id", "user_role", "user_name"]) {
    localStorage.removeItem(key);
  }
}
