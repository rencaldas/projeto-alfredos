package dev.rencaldas.alfredos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.time.Instant;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import org.json.JSONObject;
import org.junit.Test;

public class BotNewsTest {
    private static final long TEN = Instant.parse("2026-12-11T10:00:00Z").toEpochMilli();
    private static final long HOUR = 3_600_000;

    private static JSONObject empty(boolean details) throws Exception {
        return new JSONObject("{\"counts\":{\"game\":0,\"news\":0,\"security\":0,\"job\":0},\"total\":0,\"line\":\"\",\"items\":[],"
            + "\"ids\":{\"game\":[],\"news\":[],\"security\":[],\"job\":[]},\"recent\":{\"game\":[],\"news\":[],\"security\":[],\"job\":[]},"
            + "\"game\":null,\"details\":" + details + "}");
    }

    @Test
    public void pushSomaNoAlfredoCerto() throws Exception {
        JSONObject s = empty(false);
        assertTrue(BotNews.add(s, "news", "n1", "Node 26 sai", TEN));
        assertTrue(BotNews.add(s, "news", "n2", "Vite 9 sai", TEN + HOUR));
        assertTrue(BotNews.add(s, "game", "g1", "Jogo X", TEN));
        assertEquals(2, BotNews.count(s, "news"));
        assertEquals(1, BotNews.count(s, "game"));
        assertEquals(3, BotNews.total(s));
        assertEquals("Vite 9 sai", BotNews.headline(s, "news"));
        assertEquals(TEN + HOUR, BotNews.latestAt(s, "news"));
        assertEquals("Nada novo", BotNews.headline(s, "job"));
        assertEquals("3 novidades: 1 gamer, 2 jornalista.", s.getString("line"));
        assertEquals("n2", s.getJSONArray("items").getJSONObject(0).getString("id"));
    }

    @Test
    public void mostraSoOsAlfredosDaConta() throws Exception {
        JSONObject s = empty(false);
        assertTrue(BotNews.allowed(s, "job"));
        assertTrue(BotNews.allowed(null, "job"));
        s.put("bots", new org.json.JSONArray().put("game"));
        assertTrue(BotNews.allowed(s, "game"));
        assertFalse(BotNews.allowed(s, "job"));
        assertTrue(BotNews.add(s, "game", "g1", "Jogo X", TEN));
        assertFalse(BotNews.allowed(s, "security"));
    }

    @Test
    public void pushRepetidoNaoContaDuasVezes() throws Exception {
        JSONObject s = empty(false);
        assertTrue(BotNews.add(s, "news", "n1", "Node 26 sai", TEN));
        assertFalse(BotNews.add(s, "news", "n1", "Node 26 sai", TEN));
        assertEquals(1, BotNews.total(s));
    }

    @Test
    public void lidaSaiEAAnteriorVoltaAAparecer() throws Exception {
        JSONObject s = empty(false);
        BotNews.add(s, "news", "n1", "Node 26 sai", TEN);
        BotNews.add(s, "news", "n2", "Vite 9 sai", TEN + HOUR);
        assertFalse(BotNews.remove(s, Collections.singleton("outra")));
        assertTrue(BotNews.remove(s, new HashSet<>(Arrays.asList("n2", "outra"))));
        assertEquals(1, BotNews.count(s, "news"));
        assertEquals("Node 26 sai", BotNews.headline(s, "news"));
        assertTrue(BotNews.remove(s, null));
        assertEquals(0, BotNews.total(s));
        assertEquals("Tudo em dia por aqui.", s.getString("line"));
        assertEquals(0, s.getJSONArray("items").length());
    }

    @Test
    public void variasVagasSemDetalhesViramUmaLinha() throws Exception {
        JSONObject s = empty(false);
        BotNews.add(s, "job", "j1", "Nova vaga do Secretário", TEN);
        assertEquals("Nova vaga do Secretário", BotNews.headline(s, "job"));
        assertEquals("m/j1", BotNews.route(s, "job"));
        BotNews.add(s, "job", "j2", "Nova vaga do Secretário", TEN + HOUR);
        assertEquals("Vagas novas do Secretário", BotNews.headline(s, "job"));
        assertEquals("caixa/secretario?filtro=nao-lidas", BotNews.route(s, "job"));
        assertEquals(1, s.getJSONArray("items").length());
    }

    @Test
    public void comDetalhesMostraOTitulo() throws Exception {
        JSONObject s = empty(true);
        BotNews.add(s, "job", "j1", "Dev Java na Acme", TEN);
        BotNews.add(s, "job", "j2", "Dev React na Acme", TEN + HOUR);
        assertEquals("Dev React na Acme", BotNews.headline(s, "job"));
        assertEquals(2, s.getJSONArray("items").length());
    }

    @Test
    public void contaAlemDasRecentes() throws Exception {
        JSONObject s = empty(false);
        for (int i = 0; i < 20; i++) BotNews.add(s, "news", "n" + i, "Notícia " + i, TEN + i);
        assertEquals(20, BotNews.count(s, "news"));
        assertEquals(BotNews.MAX_RECENT, s.getJSONObject("recent").getJSONArray("news").length());
        assertEquals(BotNews.MAX_RECENT, s.getJSONArray("items").length());
    }

    @Test
    public void sinoContaSoAsNovasEAcompanhaPushELeitura() throws Exception {
        JSONObject s = empty(false);
        BotNews.add(s, "news", "vista", "Já vista no sino", TEN);
        JSONObject bell = empty(false);
        bell.remove("items");
        s.put("bell", bell);
        assertFalse(BotNews.add(s, "news", "vista", "Já vista no sino", TEN));
        assertEquals(0, BotNews.total(BotNews.bell(s)));
        assertTrue(BotNews.add(s, "news", "nova", "Node 26 sai", TEN + HOUR));
        assertEquals(1, BotNews.count(BotNews.bell(s), "news"));
        assertEquals(2, BotNews.count(s, "news"));
        assertEquals("m/nova", BotNews.route(BotNews.bell(s), "news"));
        assertFalse(bell.has("items"));
        assertTrue(BotNews.remove(s, Collections.singleton("nova")));
        assertEquals(0, BotNews.total(BotNews.bell(s)));
        assertEquals(1, BotNews.total(s));
    }

    @Test
    public void semSinoNoResumoValemAsNaoLidas() throws Exception {
        JSONObject s = empty(false);
        BotNews.add(s, "game", "g1", "Jogo X", TEN);
        assertEquals(1, BotNews.total(BotNews.bell(s)));
        assertEquals(0, BotNews.total(BotNews.bell(null)));
    }

    @Test
    public void resumoAntigoOuAusenteNaoQuebra() throws Exception {
        assertFalse(BotNews.add(new JSONObject("{\"total\":2}"), "news", "n1", "x", TEN));
        assertEquals(0, BotNews.count(null, "news"));
        assertEquals("caixa/gamer?filtro=nao-lidas", BotNews.route(null, "game"));
    }
}
