
import {
  Component,
  OnDestroy,
  ChangeDetectorRef,
  inject
} from '@angular/core';

// ==========================================
// TIPOS E INTERFACES
// ==========================================

type Command = 'OPEN' | 'CLOSE' | 'AUTO';

type RiskLevel =
  | 'normal'
  | 'atencao'
  | 'critico'
  | 'desconhecido';

interface Telemetry {
  deviceId: string;
  timestamp: number;
  temperature: number | null;
  humidity: number | null;
  water_level_cm: number | null;
  distance_cm: number | null;
  level_percent: number | null;
  risk: RiskLevel;
  barrier_state: string;
  barrier_mode: string;
  buzzer_active: boolean;
  safety_lock: boolean;
  last_command: string;
  command_result: string;
}

interface LoginResponse {
  authenticated: boolean;
  token: string;
  expiresIn: number;
}

interface CommandResponse {
  accepted: boolean;
  deviceId: string;
  command: Command;
  status: string;
  message: string;
}

class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
  }
}

// ==========================================
// COMPONENTE
// ==========================================

@Component({
  selector: 'app-tecnico',
  templateUrl: 'tecnico.page.html',
  styleUrls: ['tecnico.page.scss'],
  standalone: false
})
export class TecnicoPage implements OnDestroy {

  // ==========================================
  // CONFIGURAÇÕES
  // ==========================================

  private readonly api =
    'https://akbp870jth.execute-api.us-east-2.amazonaws.com';

  private readonly refreshInterval = 5000;
  private readonly offlineThreshold = 20000;

  private token = '';
  private expiresAt = 0;

  private refreshTimer?: ReturnType<typeof setInterval>;

  private refreshing = false;
  private active = false;
  private sessionVersion = 0;

  password = '';
  showPassword = false;

  loading = false;
  sending = false;

  error = '';
  message = '';

  latest: Telemetry | null = null;

  private readonly cdr = inject(ChangeDetectorRef);

  // ==========================================
  // CICLO DE VIDA
  // ==========================================

  ionViewWillEnter(): void {
    this.active = true;

    if (this.authenticated) {
      this.startPolling();
    }
  }

  ionViewWillLeave(): void {
    this.active = false;
    this.logout();
  }

  ngOnDestroy(): void {
    this.active = false;
    this.sessionVersion++;
    this.stopPolling();
    this.token = '';
  }

  // ==========================================
  // AUTENTICAÇÃO
  // ==========================================

  get authenticated(): boolean {
    return Boolean(this.token) &&
      Date.now() < this.expiresAt;
  }

  async login(): Promise<void> {

    if (!this.password || this.loading) {
      return;
    }

    const version = ++this.sessionVersion;

    this.loading = true;
    this.error = '';
    this.message = '';

    try {

      const response =
        await this.request<LoginResponse>(
          '/auth/login',
          'POST',
          { password: this.password }
        );

      if (version !== this.sessionVersion ||
          !this.active) {
        return;
      }

      if (
        !response.authenticated ||
        !response.token ||
        !Number.isFinite(response.expiresIn) ||
        response.expiresIn <= 0
      ) {
        throw new Error('Resposta de login inválida.');
      }

      this.token = response.token;

      this.expiresAt =
        Date.now() + response.expiresIn * 1000;

      this.password = '';
      this.showPassword = false;

      this.startPolling();

    } catch (err) {

      if (version !== this.sessionVersion) {
        return;
      }

      if (err instanceof ApiError &&
          err.status === 401) {

        this.error = 'Senha incorreta.';

      } else if (err instanceof ApiError &&
                 err.status === 429) {

        this.error =
          'Muitas tentativas. Aguarde alguns instantes.';

      } else {

        this.error =
          'Não foi possível autenticar. Verifique a conexão.';

      }

    } finally {

      if (version === this.sessionVersion) {
        this.loading = false;
        this.cdr.markForCheck();
      }

    }
  }

  logout(): void {

    this.sessionVersion++;

    this.stopPolling();

    this.token = '';
    this.expiresAt = 0;

    this.password = '';
    this.showPassword = false;

    this.latest = null;

    this.loading = false;
    this.sending = false;
    this.refreshing = false;

    this.error = '';
    this.message = '';

    this.cdr.markForCheck();
  }

  // ==========================================
  // COMUNICAÇÃO COM A API
  // ==========================================

  private async request<T>(
    path: string,
    method: 'GET' | 'POST' = 'GET',
    body?: object,
    authorized = false
  ): Promise<T> {

    const headers: Record<string, string> = {};

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (authorized) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const controller = new AbortController();

    const timeout = setTimeout(
      () => controller.abort(),
      10000
    );

    try {

      const response = await fetch(
        `${this.api}${path}`,
        {
          method,
          headers,
          body: body !== undefined
            ? JSON.stringify(body)
            : undefined,
          cache: 'no-store',
          signal: controller.signal
        }
      );

      if (!response.ok) {
        throw new ApiError(
          response.status,
          `HTTP ${response.status}`
        );
      }

      return await response.json() as T;

    } finally {
      clearTimeout(timeout);
    }
  }

  // ==========================================
  // TELEMETRIA
  // ==========================================

  private startPolling(): void {

    this.stopPolling();

    void this.refresh();

    this.refreshTimer = setInterval(() => {

      if (!this.authenticated) {

        this.logout();

        this.error =
          'Sessão expirada. Entre novamente.';

        this.cdr.markForCheck();

        return;
      }

      void this.refresh();

      this.cdr.markForCheck();

    }, this.refreshInterval);
  }

  private stopPolling(): void {

    if (this.refreshTimer !== undefined) {

      clearInterval(this.refreshTimer);

      this.refreshTimer = undefined;
    }
  }

  async refresh(): Promise<void> {

    if (
      this.refreshing ||
      !this.authenticated ||
      !this.active
    ) {
      return;
    }

    const version = this.sessionVersion;

    this.refreshing = true;

    try {

      const response =
        await this.request<Telemetry>(
          '/telemetry/latest'
        );

      if (
        version === this.sessionVersion &&
        this.active
      ) {
        this.latest = response;
      }

    } catch (err) {

      console.warn(
        'Falha ao atualizar telemetria:',
        err
      );

    } finally {

      if (version === this.sessionVersion) {

        this.refreshing = false;

        this.cdr.markForCheck();
      }
    }
  }

  // ==========================================
  // CONTROLE REMOTO
  // ==========================================

  async sendCommand(command: Command): Promise<void> {

    if (
      !this.authenticated ||
      !this.isOnline ||
      this.sending
    ) {
      return;
    }

    if (command === 'OPEN' && this.safetyLocked) {

      this.error =
        'A abertura está bloqueada por segurança.';

      return;
    }

    const version = this.sessionVersion;

    this.sending = true;
    this.error = '';
    this.message = '';

    try {

      const response =
        await this.request<CommandResponse>(
          '/commands',
          'POST',
          { command },
          true
        );

      if (
        version !== this.sessionVersion ||
        !this.active
      ) {
        return;
      }

      if (!response.accepted) {
        throw new Error('Comando não aceito.');
      }

      this.message =
        'Comando publicado na AWS. ' +
        'Acompanhe o estado reportado pela estação.';

      await this.refresh();

    } catch (err) {

      if (version !== this.sessionVersion) {
        return;
      }

      if (err instanceof ApiError &&
          err.status === 401) {

        this.logout();

        this.error =
          'Sessão expirada. Entre novamente.';

        this.cdr.markForCheck();

      } else if (err instanceof ApiError &&
                 err.status === 429) {

        this.error =
          'Aguarde antes de enviar outro comando.';

      } else {

        this.error =
          'Publicação não confirmada. ' +
          'Verifique o estado da estação antes de repetir.';

      }

    } finally {

      if (version === this.sessionVersion) {

        this.sending = false;

        this.cdr.markForCheck();
      }
    }
  }

  // ==========================================
  // ESTADO DA ESTAÇÃO
  // ==========================================

  get isOnline(): boolean {

    if (!this.latest) {
      return false;
    }

    const age =
      Date.now() - this.latest.timestamp;

    return Number.isFinite(age) &&
      age >= -5000 &&
      age <= this.offlineThreshold;
  }

  get lastUpdateText(): string {

    if (!this.latest) {
      return 'Aguardando telemetria';
    }

    const age =
      Date.now() - this.latest.timestamp;

    if (!Number.isFinite(age) || age < -5000) {
      return 'Horário inválido';
    }

    const seconds =
      Math.max(0, Math.floor(age / 1000));

    if (seconds < 5) {
      return 'Agora mesmo';
    }

    if (seconds < 60) {
      return `Há ${seconds} segundos`;
    }

    return `Há ${Math.floor(seconds / 60)} min`;
  }

  get risk(): RiskLevel {

    if (!this.isOnline || !this.latest) {
      return 'desconhecido';
    }

    const level = this.latest.water_level_cm;
    const percent = this.latest.level_percent;

    if (
      typeof level !== 'number' ||
      !Number.isFinite(level) ||
      level < 0 ||
      level > 100 ||
      typeof percent !== 'number' ||
      !Number.isFinite(percent) ||
      percent < 0 ||
      percent > 100
    ) {
      return 'desconhecido';
    }

    switch (this.latest.risk) {

      case 'normal':
      case 'atencao':
      case 'critico':
        return this.latest.risk;

      default:
        return 'desconhecido';
    }
  }

  get riskLabel(): string {

    switch (this.risk) {

      case 'normal':
        return 'Normal';

      case 'atencao':
        return 'Atenção';

      case 'critico':
        return 'Crítico';

      default:
        return 'Desconhecido';
    }
  }

  get safetyLocked(): boolean {

    return !this.isOnline ||
      this.risk === 'critico' ||
      this.risk === 'desconhecido' ||
      this.latest?.safety_lock !== false;
  }

  // ==========================================
  // ESTADO DOS ATUADORES
  // ==========================================

  get barrierState(): string {

    if (!this.isOnline) {
      return 'unknown';
    }

    const state = this.latest?.barrier_state;

    return state === 'open' || state === 'closed'
      ? state
      : 'unknown';
  }

  get barrierLabel(): string {

    switch (this.barrierState) {

      case 'open':
        return 'Aberta';

      case 'closed':
        return 'Fechada';

      default:
        return 'Desconhecida';
    }
  }

  get modeLabel(): string {

    if (!this.isOnline) {
      return 'Indisponível';
    }

    switch (this.latest?.barrier_mode) {

      case 'auto':
        return 'Automático';

      case 'manual_open':
        return 'Manual — aberta';

      case 'manual_close':
        return 'Manual — fechada';

      default:
        return 'Desconhecido';
    }
  }

  get buzzerLabel(): string {

    if (
      !this.isOnline ||
      typeof this.latest?.buzzer_active !== 'boolean'
    ) {
      return 'Indisponível';
    }

    return this.latest.buzzer_active
      ? 'Ativado'
      : 'Desativado';
  }

  get lastCommandLabel(): string {

    if (!this.isOnline) {
      return 'Indisponível';
    }

    switch (this.latest?.last_command) {

      case 'OPEN':
        return 'Abrir cancela';

      case 'CLOSE':
        return 'Fechar cancela';

      case 'AUTO':
        return 'Modo automático';

      case 'INVALID':
        return 'Comando inválido';

      case 'NONE':
        return 'Nenhum comando';

      default:
        return 'Desconhecido';
    }
  }

  get commandResultLabel(): string {

    if (!this.isOnline) {
      return 'Indisponível';
    }

    switch (this.latest?.command_result) {

      case 'applied':
        return 'Aplicado pelo controlador';

      case 'rejected_safety':
        return 'Bloqueado por segurança';

      case 'overridden_safety':
        return 'Substituído pela proteção';

      case 'invalid_command':
        return 'Comando inválido';

      case 'none':
        return 'Nenhum comando processado';

      default:
        return 'Desconhecido';
    }
  }

  formatValue(
    value: number | null | undefined
  ): string {

    if (
      typeof value !== 'number' ||
      !Number.isFinite(value)
    ) {
      return '--';
    }

    return value.toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    });
  }
}
