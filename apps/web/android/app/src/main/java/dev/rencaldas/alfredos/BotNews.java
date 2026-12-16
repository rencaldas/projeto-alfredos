package dev.rencaldas.alfredos;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Regras do resumo que alimenta os widgets e o cartão da tela de bloqueio. A interface grava o resumo inteiro;
 * aqui ele é ajustado quando um push chega ou uma mensagem é lida com o app fechado.
 */
final class BotNews {
    static final int MAX_RECENT = 12;
    private static final String[] ORDER = { "game", "news", "job", "security" };
    private static final Locale PT_BR = new Locale("pt", "BR");

    private BotNews() {}

    /** As novas do sino, que valem na tela de bloqueio. Resumos gravados por versões antigas não trazem: aí valem as não lidas. */
    static JSONObject bell(JSONObject snapshot) {
        JSONObject bell = snapshot != null ? snapshot.optJSONObject("bell") : null;
        return bell != null ? bell : snapshot;
    }

    private static boolean isPrivate(String bot) {
        return "job".equals(bot) || "security".equals(bot);
    }

    static boolean details(JSONObject snapshot) {
        return snapshot != null && snapshot.optBoolean("details", false);
    }

    /** Se a conta tem este Alfredo. Resumos gravados por versões antigas não trazem a lista: aí valem todos. */
    static boolean allowed(JSONObject snapshot, String bot) {
        JSONArray bots = snapshot != null ? snapshot.optJSONArray("bots") : null;
        if (bots == null) return true;
        for (int i = 0; i < bots.length(); i++) if (bot.equals(bots.optString(i))) return true;
        return false;
    }

    static int count(JSONObject snapshot, String bot) {
        JSONObject counts = snapshot != null ? snapshot.optJSONObject("counts") : null;
        return counts != null ? counts.optInt(bot, 0) : 0;
    }

    static int total(JSONObject snapshot) {
        return snapshot != null ? snapshot.optInt("total", 0) : 0;
    }

    private static JSONObject latest(JSONObject snapshot, String bot) {
        JSONObject recent = snapshot != null ? snapshot.optJSONObject("recent") : null;
        JSONArray list = recent != null ? recent.optJSONArray(bot) : null;
        return list != null ? list.optJSONObject(0) : null;
    }

    /** A mensagem mais nova do Alfredo, ou um texto genérico quando há várias que não podem mostrar detalhes. */
    static String headline(JSONObject snapshot, String bot) {
        int count = count(snapshot, bot);
        if (count == 0) return "Nada novo";
        if (count > 1 && isPrivate(bot) && !details(snapshot)) return groupTitle(bot);
        JSONObject latest = latest(snapshot, bot);
        String title = latest != null ? latest.optString("title") : "";
        if (!title.isEmpty()) return title;
        return count == 1 ? "1 novidade" : count + " novidades";
    }

    static long latestAt(JSONObject snapshot, String bot) {
        JSONObject latest = count(snapshot, bot) > 0 ? latest(snapshot, bot) : null;
        return latest != null ? at(latest) : 0;
    }

    /** Uma novidade abre a própria mensagem; várias abrem a lista de não lidas do Alfredo. */
    static String route(JSONObject snapshot, String bot) {
        JSONObject latest = count(snapshot, bot) == 1 ? latest(snapshot, bot) : null;
        String id = latest != null ? latest.optString("id") : "";
        return id.matches("[\\w-]+") ? "m/" + id : unreadRoute(bot);
    }

    private static String unreadRoute(String bot) {
        return "caixa/" + Widgets.slug(bot) + "?filtro=nao-lidas";
    }

    /** Soma uma mensagem recebida por push às não lidas e ao sino. Devolve false se ela já estava no resumo. */
    static boolean add(JSONObject snapshot, String bot, String id, String title, long at) throws JSONException {
        // Um push repetido não volta para o sino: ela pode já ter sido vista lá e continuar não lida.
        if (!addTo(snapshot, bot, id, title, at)) return false;
        JSONObject bell = snapshot.optJSONObject("bell");
        if (bell != null) addTo(bell, bot, id, title, at);
        return true;
    }

    private static boolean addTo(JSONObject snapshot, String bot, String id, String title, long at) throws JSONException {
        JSONObject ids = snapshot.optJSONObject("ids");
        JSONObject recent = snapshot.optJSONObject("recent");
        if (ids == null || recent == null) return false;
        JSONArray known = ids.optJSONArray(bot);
        if (known == null) known = new JSONArray();
        for (int i = 0; i < known.length(); i++) {
            if (id.equalsIgnoreCase(known.optString(i))) return false;
        }
        ids.put(bot, known.put(id));

        JSONArray next = new JSONArray().put(new JSONObject()
            .put("id", id).put("bot", bot).put("title", title)
            .put("at", Instant.ofEpochMilli(at).toString()).put("link", "m/" + id));
        JSONArray old = recent.optJSONArray(bot);
        for (int i = 0; old != null && i < old.length() && next.length() < MAX_RECENT; i++) next.put(old.get(i));
        recent.put(bot, next);
        recount(snapshot);
        return true;
    }

    /** Tira as mensagens lidas. Com gone nulo, zera tudo. Devolve false se nada mudou. */
    static boolean remove(JSONObject snapshot, Set<String> gone) throws JSONException {
        boolean changed = removeFrom(snapshot, gone);
        JSONObject bell = snapshot.optJSONObject("bell");
        return (bell != null && removeFrom(bell, gone)) || changed;
    }

    private static boolean removeFrom(JSONObject snapshot, Set<String> gone) throws JSONException {
        JSONObject ids = snapshot.optJSONObject("ids");
        JSONObject recent = snapshot.optJSONObject("recent");
        if (ids == null || recent == null) return false;
        boolean changed = false;
        for (String bot : ORDER) {
            JSONArray known = ids.optJSONArray(bot);
            if (known == null) continue;
            JSONArray left = new JSONArray();
            for (int i = 0; i < known.length(); i++) {
                if (stays(known.optString(i), gone)) left.put(known.get(i));
            }
            if (left.length() == known.length()) continue;
            changed = true;
            ids.put(bot, left);
            JSONArray list = recent.optJSONArray(bot);
            JSONArray rest = new JSONArray();
            for (int i = 0; list != null && i < list.length(); i++) {
                JSONObject item = list.optJSONObject(i);
                if (item != null && stays(item.optString("id"), gone)) rest.put(item);
            }
            recent.put(bot, rest);
        }
        if (changed) recount(snapshot);
        return changed;
    }

    private static boolean stays(String id, Set<String> gone) {
        return gone != null && !gone.contains(id);
    }

    private static void recount(JSONObject snapshot) throws JSONException {
        JSONObject ids = snapshot.getJSONObject("ids");
        JSONObject counts = new JSONObject();
        int total = 0;
        for (String bot : ORDER) {
            JSONArray list = ids.optJSONArray(bot);
            int count = list != null ? list.length() : 0;
            counts.put(bot, count);
            total += count;
        }
        snapshot.put("counts", counts).put("total", total);
        snapshot.put("line", line(snapshot));
        if (snapshot.has("items")) snapshot.put("items", items(snapshot));
    }

    private static String line(JSONObject snapshot) {
        int total = total(snapshot);
        if (total == 0) return "Tudo em dia por aqui.";
        List<String> parts = new ArrayList<>();
        for (String bot : ORDER) {
            int count = count(snapshot, bot);
            if (count > 0) parts.add(count + " " + Widgets.label(bot).toLowerCase(PT_BR));
        }
        return Widgets.news(total) + ": " + String.join(", ", parts) + ".";
    }

    private static String groupTitle(String bot) {
        return "job".equals(bot) ? "Vagas novas do Secretário" : "Alertas novos do Sentinela";
    }

    /** A lista do widget Caixa de entrada, com as mesmas regras de agrupamento da interface. */
    private static JSONArray items(JSONObject snapshot) throws JSONException {
        JSONObject recent = snapshot.getJSONObject("recent");
        List<JSONObject> all = new ArrayList<>();
        for (String bot : ORDER) {
            JSONArray list = recent.optJSONArray(bot);
            if (list == null || list.length() == 0) continue;
            if (isPrivate(bot) && !details(snapshot) && count(snapshot, bot) > 1) {
                JSONObject first = list.getJSONObject(0);
                all.add(new JSONObject().put("id", first.optString("id")).put("bot", bot).put("title", groupTitle(bot))
                    .put("at", first.optString("at")).put("link", unreadRoute(bot)));
                continue;
            }
            for (int i = 0; i < list.length(); i++) all.add(list.getJSONObject(i));
        }
        Collections.sort(all, (a, b) -> Long.compare(at(b), at(a)));
        return new JSONArray(all.subList(0, Math.min(all.size(), MAX_RECENT)));
    }

    private static long at(JSONObject item) {
        try {
            return Instant.parse(item.optString("at")).toEpochMilli();
        } catch (Exception invalid) {
            return 0;
        }
    }
}
