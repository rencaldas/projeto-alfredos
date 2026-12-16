import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type { BotAccess } from '../lib/data';
import { biometricAvailable, disableBiometricLogin, enableBiometricLogin } from '../lib/biometric';
import { isIosApp, isNative, onAppResume } from '../lib/native';
import {
  githubLockScreen, githubUser, isGithubUser, normalizeGithubUser, setGithubLockScreen, setGithubUser, setWidgetDetails, widgetDetails
} from '../lib/prefs';
import { supabase } from '../lib/supabase';
import { enablePush, openNotificationSettings, quietLabel, registerPush, type QuietHours } from '../lib/push';
import { POSITIONS, SIZES, shrinkPhoto, wallpaperMessage, type WallpaperPosition, type WallpaperStatus, type WallpaperWeeks } from '../lib/wallpaper';
import { Alfredos, biometricLoginEnabled, type WidgetKind, type WidgetsStatus } from '../lib/vault';
import { ChangePassword } from './Password';
import { Icon, useConfirm, useToast } from './ui';

const WIDGETS: { kind: WidgetKind; name: string; text: string }[] = [
  { kind: 'bots', name: 'Novidades de cada Alfredo', text: 'Uma linha por Alfredo, com quantas novas e qual é a última. Também vai na tela de bloqueio.' },
  { kind: 'summary', name: 'Resumo dos Alfredos', text: 'Quantas novidades cada Alfredo tem. Esticado, mostra a frase do dia.' },
  { kind: 'inbox', name: 'Caixa de entrada', text: 'As últimas mensagens não lidas; um toque abre a mensagem.' },
  { kind: 'game', name: 'Jogo grátis', text: 'A capa do jogo grátis da vez, com o prazo e o botão de resgatar.' },
  { kind: 'github', name: 'Contribuições no GitHub', text: 'O seu gráfico de commits, atualizado a cada 3 horas.' }
];

const PIN_BY_HAND = 'Segure um espaço vazio da tela inicial e escolha Widgets › Alfredos.';
const HOURS = Array.from({ length: 24 }, (_, h) => h);

function Switch({ label, hint, on, onToggle }: { label: string; hint?: string; on: boolean; onToggle: () => void }) {
  return (
    <div className="setting-switch">
      <span className="setting-copy"><strong>{label}</strong>{hint && <span>{hint}</span>}</span>
      <button className="switch" type="button" role="switch" aria-checked={on} aria-label={label} onClick={onToggle}><span /></button>
    </div>
  );
}

interface SettingsProps {
  access: BotAccess;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSignOut?: () => void;
  onWidgetsChanged: () => void;
}

export function Settings({ access, theme, onToggleTheme, onSignOut, onWidgetsChanged }: SettingsProps) {
  const toast = useToast();
  const confirm = useConfirm();
  const hasPrivate = access.bots.includes('job') || access.bots.includes('security');
  const gamerOnly = access.bots.length === 1 && access.bots[0] === 'game';
  const widgets = WIDGETS.filter(({ kind }) => (kind !== 'github' || access.isOwner) && (kind !== 'bots' || access.bots.length > 1)
    && (kind !== 'game' || access.bots.includes('game')));

  const [bio, setBio] = useState(biometricLoginEnabled);
  const [askPassword, setAskPassword] = useState(false);
  const [bioPassword, setBioPassword] = useState('');
  const [bioBusy, setBioBusy] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [status, setStatus] = useState<WidgetsStatus | null>(null);
  const [details, setDetails] = useState(widgetDetails);
  const [user, setUser] = useState(githubUser);
  const [savedUser, setSavedUser] = useState(githubUser);
  const [lock, setLock] = useState(githubLockScreen);
  const [botsLock, setBotsLock] = useState(false);
  const [push, setPush] = useState<boolean | null>(null);
  const [quiet, setQuiet] = useState<QuietHours | null>(null);
  const [battery, setBattery] = useState<boolean | null>(null);
  const [wall, setWall] = useState<WallpaperStatus | null>(null);
  const [wallBusy, setWallBusy] = useState(false);
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    if (!isNative) return;
    const refresh = () => {
      Alfredos.widgetsStatus().then(setStatus).catch(() => setStatus(null));
      Alfredos.notificationsStatus().then((s) => setPush(s.granted)).catch(() => setPush(false));
      Alfredos.lockWallpaperStatus().then(setWall).catch(() => setWall(null));
      Alfredos.botsLock().then((s) => setBotsLock(s.enabled)).catch(() => setBotsLock(false));
      Alfredos.quietHours().then(setQuiet).catch(() => setQuiet(null));
      Alfredos.batteryStatus().then((s) => setBattery(s.unrestricted)).catch(() => setBattery(null));
    };
    biometricAvailable().then(setBioAvailable);
    refresh();
    return onAppResume(refresh);
  }, []);

  const pin = async (kind: WidgetKind) => {
    const { requested } = await Alfredos.widgetsPin({ kind }).catch(() => ({ requested: false }));
    if (!requested) { toast(PIN_BY_HAND); return; }
    const before = status?.placed[kind] ?? 0;
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const next = await Alfredos.widgetsStatus().catch(() => null);
      if (next) setStatus(next);
      if (next && next.placed[kind] > before) { toast('Widget na tela inicial'); return; }
    }
  };

  const toggleDetails = () => {
    const next = !details;
    setWidgetDetails(next);
    setDetails(next);
    onWidgetsChanged();
    toast(next ? 'Widgets mostram vagas e alertas' : 'Widgets escondem vagas e alertas');
  };

  const toggleBotsLock = async () => {
    const next = !botsLock;
    if (next) {
      const { granted } = await Alfredos.notificationsRequest().catch(() => ({ granted: false }));
      if (!granted) { toast('Permita os avisos do Alfredos nas configurações do Android'); return; }
    }
    try {
      setBotsLock((await Alfredos.setBotsLock({ enabled: next })).enabled);
      toast(next ? 'Novidades na tela de bloqueio' : 'Novidades fora da tela de bloqueio');
    } catch {
      toast('Não foi possível salvar');
    }
  };

  const applyGithub = async (username: string, lockScreen: boolean) => {
    try {
      await Alfredos.githubConfig({ username, lockScreen });
    } catch {
      toast('Não foi possível salvar');
      return false;
    }
    setGithubUser(username);
    setGithubLockScreen(lockScreen);
    setSavedUser(username);
    setLock(lockScreen);
    return true;
  };

  const typed = normalizeGithubUser(user);
  const saveUser = async (event: FormEvent) => {
    event.preventDefault();
    if (!isGithubUser(typed)) { toast('Usuário do GitHub inválido'); return; }
    if (await applyGithub(typed, typed ? lock : false)) {
      setUser(typed);
      toast(typed ? `Mostrando @${typed}` : 'Widget do GitHub sem usuário');
    }
  };

  const toggleLock = async () => {
    if (lock) {
      if (await applyGithub(savedUser, false)) toast('Gráfico fora da tela de bloqueio');
      return;
    }
    if (!savedUser) { toast('Salve o usuário do GitHub primeiro'); return; }
    const { granted } = await Alfredos.notificationsRequest().catch(() => ({ granted: false }));
    if (!granted) { toast('Permita os avisos do Alfredos nas configurações do Android'); return; }
    if (await applyGithub(savedUser, true)) toast('Gráfico na tela de bloqueio');
  };

  const changeQuiet = async (change: Partial<QuietHours>, text: string) => {
    try {
      setQuiet(await Alfredos.setQuietHours(change));
      toast(text);
    } catch {
      toast('Não foi possível salvar');
    }
  };

  const runWall = async (task: () => Promise<WallpaperStatus>, failure: string) => {
    setWallBusy(true);
    try {
      const next = await task();
      setWall(next);
      toast(wallpaperMessage(next.result));
    } catch (error) {
      toast((error as { code?: string })?.code === 'no_user' ? 'Salve o usuário do GitHub primeiro' : failure);
    } finally {
      setWallBusy(false);
    }
  };
  const toggleWall = () => {
    if (wallBusy) return;
    runWall(() => Alfredos.lockWallpaper({ enabled: !wall?.enabled, position: wall?.position ?? 'bottom', weeks: wall?.weeks ?? 17 }), 'Não foi possível trocar o papel de parede');
  };
  const moveWall = (position: WallpaperPosition) => {
    if (wallBusy || !wall || position === wall.position) return;
    runWall(() => Alfredos.lockWallpaper({ enabled: true, position, weeks: wall.weeks }), 'Não foi possível mudar a altura');
  };
  const resizeWall = (weeks: WallpaperWeeks) => {
    if (wallBusy || !wall || weeks === wall.weeks) return;
    runWall(() => Alfredos.lockWallpaper({ enabled: true, position: wall.position, weeks }), 'Não foi possível mudar o tamanho');
  };
  const pickPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || wallBusy) return;
    runWall(async () => Alfredos.lockWallpaperPhoto({ data: await shrinkPhoto(file) }), 'Não foi possível usar essa foto');
  };
  const clearPhoto = () => {
    if (!wallBusy) runWall(() => Alfredos.lockWallpaperPhoto({}), 'Não foi possível tirar a foto');
  };

  const toggleBio = async () => {
    if (bio) { await disableBiometricLogin(); setBio(false); toast('Digital desligada'); return; }
    setAskPassword((open) => !open);
  };

  const confirmBio = async (event: FormEvent) => {
    event.preventDefault();
    setBioBusy(true);
    const { data } = await supabase.auth.getSession();
    const email = data.session?.user.email;
    if (!email) { setBioBusy(false); toast('Não foi possível ativar a digital'); return; }
    const login = { email, password: bioPassword };
    const { error } = await supabase.auth.signInWithPassword(login);
    if (error) {
      setBioBusy(false);
      toast(error.status === 400 ? 'Senha incorreta' : 'Sem conexão. Tente de novo.');
      return;
    }
    const ok = await enableBiometricLogin(login);
    setBioBusy(false);
    setBioPassword('');
    setBio(ok);
    if (ok) setAskPassword(false);
    toast(ok ? 'Digital ativada' : 'Não foi possível ativar a digital');
  };

  const askSignOut = async () => {
    if (onSignOut && await confirm({ title: 'Sair da conta?', message: 'Você vai precisar entrar de novo com e-mail e senha.', confirmLabel: 'Sair' })) onSignOut();
  };

  return (
    <div className="settings">
      <div className="inbox-head"><h1>Ajustes</h1></div>

      {isNative && push !== null && (
        <section className="settings-card" aria-labelledby="ajustes-avisos">
          <h2 id="ajustes-avisos">Notificações</h2>
          <p className="settings-hint">
            {push
              ? gamerOnly ? 'Ligadas neste celular.' : 'Ligadas neste celular. Cada Alfredo tem o seu canal: dá para silenciar as notícias e deixar os alertas tocando, por exemplo.'
              : gamerOnly
                ? 'Desligadas. Ligue para saber na hora quando um jogo da sua lista entrar em promoção ou aparecer um jogo grátis.'
                : 'Desligadas. Ligue para saber na hora quando chegar vaga, alerta de segurança ou jogo grátis.'}
          </p>
          <div className="settings-actions">
            {!push && (
              <button className="primary-btn" type="button" onClick={async () => {
                const result = await enablePush();
                setPush(result === 'ok');
                toast(result === 'ok' ? 'Notificações ligadas' : result === 'denied' ? 'Permita as notificações do Alfredos nos ajustes do Android' : 'Não foi possível ligar agora');
              }}>Ligar notificações</button>
            )}
            {push && (
              <button className="settings-btn" type="button" onClick={async () => {
                toast((await registerPush(true)) === 'ok' ? 'Celular registrado para avisos' : 'Não foi possível registrar agora');
              }}>Registrar de novo</button>
            )}
            <button className="settings-btn" type="button" onClick={openNotificationSettings}>Escolher o que avisa</button>
          </div>
          {quiet && (
            <>
              <Switch label={`Horário silencioso (${quietLabel(quiet)})`} on={quiet.enabled}
                onToggle={() => changeQuiet({ enabled: !quiet.enabled }, quiet.enabled ? 'Horário silencioso desligado' : `Silêncio das ${quietLabel(quiet)}`)}
                hint="Nesse horário os avisos chegam sem som nem vibração. Eles continuam na lista de notificações." />
              {quiet.enabled && (
                <div className="quiet-hours">
                  <label>Das
                    <select value={quiet.start} onChange={(e) => changeQuiet({ start: Number(e.target.value) }, 'Horário salvo')}>
                      {HOURS.map((h) => <option key={h} value={h}>{h}h</option>)}
                    </select>
                  </label>
                  <label>às
                    <select value={quiet.end} onChange={(e) => changeQuiet({ end: Number(e.target.value) }, 'Horário salvo')}>
                      {HOURS.map((h) => <option key={h} value={h}>{h}h</option>)}
                    </select>
                  </label>
                </div>
              )}
              {quiet.enabled && access.bots.includes('security') && (
                <Switch label="Alerta importante do Sentinela toca mesmo assim" on={quiet.sentinel}
                  onToggle={() => changeQuiet({ sentinel: !quiet.sentinel }, quiet.sentinel ? 'Alertas também ficam em silêncio' : 'Alertas importantes furam o silêncio')}
                  hint="Vale só para vulnerabilidade de severidade alta. Os outros avisos seguem o silêncio." />
              )}
            </>
          )}
          {battery === false && (
            <div className="settings-battery">
              <p className="settings-hint settings-hint-flat">O Android está economizando bateria com o Alfredos, e isso pode atrasar os avisos. Toque abaixo, entre em Bateria e escolha "Sem restrições". No Samsung, confira também se o app não está em "Apps em suspensão".</p>
              <button className="settings-btn" type="button" onClick={async () => {
                await Alfredos.batteryRequest().catch(() => toast('Abra Configurações › Apps › Alfredos › Bateria e escolha "Sem restrições"'));
              }}>Não atrasar os avisos</button>
            </div>
          )}
        </section>
      )}

      {isNative && (
        <section className="settings-card" aria-labelledby="ajustes-widgets">
          <h2 id="ajustes-widgets">Widgets</h2>
          <p className="settings-hint">Os Alfredos na tela inicial e na tela de bloqueio do celular.</p>
          <ul className="widget-list">
            {widgets.map((widget) => {
              const placed = status?.placed[widget.kind] ?? 0;
              return (
                <li key={widget.kind}>
                  <span className="widget-copy"><strong>{widget.name}</strong><span>{widget.text}</span></span>
                  {placed > 0 && <span className="widget-on">Na tela</span>}
                  <button className="settings-btn" type="button" onClick={() => pin(widget.kind)}>{placed > 0 ? 'Mais um' : 'Adicionar'}</button>
                </li>
              );
            })}
          </ul>
          {status && !status.pinSupported && <p className="settings-hint">O seu launcher não aceita adicionar por aqui. {PIN_BY_HAND}</p>}
          <Switch label="Novidades na tela de bloqueio" on={botsLock} onToggle={toggleBotsLock}
            hint="Um cartão fixo e sem som com as novas de cada Alfredo, junto das notificações. Some quando não há nada novo. Depende de o celular mostrar o conteúdo das notificações na tela de bloqueio." />
          {hasPrivate && (
            <Switch label="Mostrar detalhes de vagas e alertas" on={details} onToggle={toggleDetails}
              hint="Vale também para a tela de bloqueio. Desligado, aparece só “Nova vaga do Secretário” e “Alerta do Sentinela”, para quem pegar o celular não ver os detalhes." />
          )}
        </section>
      )}

      {isNative && access.isOwner && (
        <section className="settings-card" aria-labelledby="ajustes-github">
          <h2 id="ajustes-github">GitHub</h2>
          <form className="settings-form" onSubmit={saveUser}>
            <label>Usuário
              <input value={user} onChange={(event) => setUser(event.target.value)} placeholder="seu-usuario"
                autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" maxLength={40} />
            </label>
            <button className="primary-btn" type="submit" disabled={typed === savedUser}>Salvar</button>
          </form>
          <Switch label="Mostrar na tela de bloqueio" on={lock} onToggle={toggleLock}
            hint="Um cartão fixo e silencioso com o gráfico, junto das notificações. Depende de o celular mostrar notificações silenciosas com o conteúdo na tela de bloqueio." />
          {wall && (
            <>
              <Switch label="Gráfico no papel de parede da tela de bloqueio" on={wall.enabled} onToggle={toggleWall}
                hint="Funciona em qualquer Android, Samsung incluído: o app desenha o gráfico num papel de parede só da tela de bloqueio e redesenha quando ele muda. Ao desligar, o Android tira esse papel de parede da tela de bloqueio." />
              {wall.enabled && (
                <div className="wall-options" aria-busy={wallBusy}>
                  <div className="wall-positions" role="radiogroup" aria-label="Tamanho do gráfico">
                    {SIZES.map((s) => (
                      <button key={s.value} type="button" role="radio" aria-checked={wall.weeks === s.value} disabled={wallBusy}
                        className={`settings-btn${wall.weeks === s.value ? ' active' : ''}`} onClick={() => resizeWall(s.value)}>{s.label}</button>
                    ))}
                  </div>
                  <div className="wall-positions" role="radiogroup" aria-label="Altura do gráfico">
                    {POSITIONS.map((p) => (
                      <button key={p.value} type="button" role="radio" aria-checked={wall.position === p.value} disabled={wallBusy}
                        className={`settings-btn${wall.position === p.value ? ' active' : ''}`} onClick={() => moveWall(p.value)}>{p.label}</button>
                    ))}
                  </div>
                  <div className="settings-actions">
                    <label className={`settings-btn wall-photo${wallBusy ? ' disabled' : ''}`}>
                      {wall.hasPhoto ? 'Trocar a foto de fundo' : 'Usar uma foto de fundo'}
                      <input type="file" accept="image/*" hidden disabled={wallBusy} onChange={pickPhoto} />
                    </label>
                    {wall.hasPhoto && <button className="settings-btn" type="button" disabled={wallBusy} onClick={clearPhoto}>Voltar ao fundo do app</button>}
                  </div>
                  {wallBusy && <p className="settings-hint settings-hint-flat">Desenhando o papel de parede…</p>}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {isNative && bioAvailable && onSignOut && (
        <section className="settings-card" aria-labelledby="ajustes-seguranca">
          <h2 id="ajustes-seguranca">Segurança</h2>
          <Switch label="Entrar com a digital" on={bio} onToggle={toggleBio}
            hint="O app abre direto, sem pedir nada. Quando precisar entrar de novo (depois de sair da conta ou se a sessão cair), a digital entra no lugar da senha." />
          {askPassword && !bio && (
            <form className="settings-form" onSubmit={confirmBio}>
              <label>Confirme sua senha
                <input type="password" autoComplete="current-password" required value={bioPassword}
                  onChange={(event) => setBioPassword(event.target.value)} />
              </label>
              <button className="primary-btn" type="submit" disabled={bioBusy || !bioPassword}>{bioBusy ? 'Ativando…' : 'Ativar'}</button>
            </form>
          )}
        </section>
      )}

      {!isNative && !isIosApp && (
        <section className="settings-card" aria-labelledby="ajustes-app">
          <h2 id="ajustes-app">No celular</h2>
          <p className="settings-hint settings-hint-flat">Widgets, entrada com a digital e as novidades na tela de bloqueio são recursos do Android: os ajustes deles aparecem aqui quando você abre o app Alfredos no celular.</p>
        </section>
      )}

      <section className="settings-card" aria-labelledby="ajustes-aparencia">
        <h2 id="ajustes-aparencia">Aparência</h2>
        <Switch label="Modo escuro" on={theme === 'dark'} onToggle={onToggleTheme} />
      </section>

      {onSignOut && (
        <section className="settings-card" aria-labelledby="ajustes-conta">
          <h2 id="ajustes-conta">Conta</h2>
          {changing
            ? <ChangePassword onClose={() => setChanging(false)} />
            : (
              <div className="settings-actions">
                <button className="settings-btn" type="button" onClick={() => setChanging(true)}>Trocar a senha</button>
                <button className="primary-btn danger" type="button" onClick={askSignOut}><Icon name="i-logout" />Sair da conta</button>
              </div>
            )}
        </section>
      )}

      <p className="settings-hint settings-hint-flat app-version">
        Versão {__APP_VERSION__} · build {__APP_BUILD__}{__APP_COMMIT__ && ` · ${__APP_COMMIT__}`}
      </p>
    </div>
  );
}
