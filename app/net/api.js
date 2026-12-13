// ============================================================
// Stellaire TCG — Liaison avec Supabase
// Deux petites fonctions suffisent : appeler une fonction de la base
// (call) et lire une table publique (selectRows). Elles ne lèvent
// jamais d'erreur : elles renvoient toujours { ok, data }.
// La clé ci-dessous est la clé publique « publishable » : il est
// normal qu'elle soit visible. Aucune autre clé ne doit apparaître ici.
// ============================================================
export const SUPABASE_URL = "https://fswqpmseixnhsncgvkhx.supabase.co";
export const SUPABASE_KEY = "sb_publishable_DcQRqgrPLANC1svMbtCJow_VF67KV3x";

// available : null = pas encore essayé, true / false = dernier appel réussi ou non
export const network = { available: null };

async function request(path, options) {
  try {
    const response = await fetch(SUPABASE_URL + path, {
      ...options,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${options.token || SUPABASE_KEY}`,
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    if (!response.ok) {
      network.available = response.status < 500 ? network.available : false;
      let message = `HTTP ${response.status}`;
      try { message = (await response.json()).message || message; } catch (e) {}
      return { ok: false, error: message };
    }
    network.available = true;
    if (response.status === 204) return { ok: true, data: null };
    const text = await response.text();
    return { ok: true, data: text ? JSON.parse(text) : null };
  } catch (error) {
    network.available = false;
    return { ok: false, error: String(error) };
  }
}

// Appelle une fonction de la base. options : { keepalive, token }
// keepalive : la requête part même si la page se ferme (limité à ~60 Ko par le navigateur)
export function call(fn, params = {}, options = {}) {
  const body = JSON.stringify(params);
  return request(`/rest/v1/rpc/${fn}`, { method: "POST", body, token: options.token, keepalive: !!options.keepalive && body.length < 60000 });
}

// Lit une table publique. query = paramètres PostgREST, ex. "select=pseudo,cartes&order=cartes.desc&limit=50"
export function selectRows(table, query = "select=*") {
  return request(`/rest/v1/${table}?${query}`, { method: "GET" });
}
