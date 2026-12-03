
import {
  Component,
  AfterViewInit,
  OnDestroy,
  ElementRef,
  ViewChild,
  ChangeDetectorRef
} from '@angular/core';

import Chart from 'chart.js/auto';

type RiskLevel =
  | 'normal'
  | 'atencao'
  | 'critico'
  | 'desconhecido';

interface Telemetry {
  deviceId: string;
  timestamp: number;
  distance_cm: number | null;
  water_level_cm: number | null;
  level_percent: number | null;
  temperature: number | null;
  humidity: number | null;
  risk: RiskLevel;
}

interface HistoryResponse {
  deviceId: string;
  count: number;
  items: Telemetry[];
}

interface RiskInfo {
  title: string;
  description: string;
  icon: string;
}

interface AlertItem {
  timestamp: number;
  risk: RiskLevel;
  title: string;
  description: string;
}

interface TrendInfo {
  direction: 'up' | 'down' | 'stable' | 'unknown';
  label: string;
  description: string;
  icon: string;
}

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: false
})
export class HomePage implements AfterViewInit, OnDestroy {

  @ViewChild('waterChart')
  waterChart!: ElementRef<HTMLCanvasElement>;

  // ==========================================
  // CONFIGURAÇÃO DA API
  // ==========================================

  private readonly api =
    'https://akbp870jth.execute-api.us-east-2.amazonaws.com';

  private readonly refreshInterval = 5000;
  private readonly offlineThreshold = 20000;

  private readonly attentionLevel = 31;
  private readonly criticalLevel = 66;

  private refreshTimer?: ReturnType<typeof setInterval>;
  private clockTimer?: ReturnType<typeof setInterval>;

  private chart?: Chart;
  private destroyed = false;

  // ==========================================
  // ESTADO DA APLICAÇÃO
  // ==========================================

  latest: Telemetry | null = null;
  history: Telemetry[] = [];

  loading = false;
  error = '';

  now = Date.now();

  historyLimit = 60;

  readonly periods = [
    { label: '5 min', limit: 60 },
    { label: '15 min', limit: 180 },
    { label: '1 hora', limit: 720 }
  ];

  private readonly riskDefinitions:
    Record<RiskLevel, RiskInfo> = {

      normal: {
        title: 'Nível normal',
        description:
          'O nível da água está dentro dos limites normais ' +
          'da estação. Continue acompanhando as atualizações ' +
          'e os avisos oficiais da região.',
        icon: 'shield-checkmark-outline'
      },

      atencao: {
        title: 'Estado de atenção',
        description:
          'O nível da água está elevado. Redobre a atenção, ' +
          'acompanhe as atualizações e evite áreas sujeitas ' +
          'a alagamentos.',
        icon: 'alert-circle-outline'
      },

      critico: {
        title: 'Estado crítico',
        description:
          'O canal atingiu uma condição crítica. Evite ' +
          'áreas inundadas, procure um local seguro e siga ' +
          'as orientações da Defesa Civil.',
        icon: 'warning-outline'
      },

      desconhecido: {
        title: 'Situação desconhecida',
        description:
          'Não há informações recentes ou válidas para ' +
          'avaliar o nível de risco. Consulte os canais ' +
          'oficiais de monitoramento e emergência.',
        icon: 'cloud-offline-outline'
      }

    };

  constructor(private readonly cdr: ChangeDetectorRef) {}

  // ==========================================
  // CICLO DE VIDA
  // ==========================================

  ngAfterViewInit(): void {

    this.createChart();

    // Executa após a renderização inicial.
    setTimeout(() => {
      if (!this.destroyed) {
        void this.refresh();
      }
    }, 0);

    this.refreshTimer = setInterval(() => {
      void this.refresh();
    }, this.refreshInterval);

    this.clockTimer = setInterval(() => {
      this.now = Date.now();

      if (!this.destroyed) {
        this.cdr.markForCheck();
      }
    }, 1000);

  }

  ngOnDestroy(): void {

    this.destroyed = true;

    if (this.refreshTimer !== undefined) {
      clearInterval(this.refreshTimer);
    }

    if (this.clockTimer !== undefined) {
      clearInterval(this.clockTimer);
    }

    this.chart?.destroy();

  }

  // ==========================================
  // COMUNICAÇÃO COM A AWS
  // ==========================================

  private async request<T>(path: string): Promise<T> {

    const controller = new AbortController();

    const timeout = setTimeout(() => {
      controller.abort();
    }, 10000);

    try {

      const baseUrl = this.api.replace(/\/+$/, '');

      const response = await fetch(
        `${baseUrl}${path}`,
        {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      return await response.json() as T;

    } finally {
      clearTimeout(timeout);
    }

  }

  async refresh(): Promise<void> {

    if (this.loading || this.destroyed) {
      return;
    }

    this.loading = true;

    const requestedLimit = this.historyLimit;

    this.cdr.markForCheck();

    try {

      const [latestResult, historyResult] =
        await Promise.allSettled([

          this.request<Telemetry>(
            '/telemetry/latest'
          ),

          this.request<HistoryResponse>(
            `/telemetry/history?limit=${requestedLimit}`
          )

        ]);

      if (this.destroyed) {
        return;
      }

      if (latestResult.status === 'fulfilled') {
        this.latest = latestResult.value;
      }

      if (
        historyResult.status === 'fulfilled' &&
        requestedLimit === this.historyLimit
      ) {

        const items = historyResult.value.items;

        if (Array.isArray(items)) {

          this.history = items
            .filter(item =>
              Number.isFinite(item.timestamp)
            )
            .sort((a, b) =>
              a.timestamp - b.timestamp
            );

          this.updateChart();

        }

      }

      if (
        latestResult.status === 'rejected' ||
        historyResult.status === 'rejected'
      ) {

        this.error =
          'Não foi possível atualizar todos os dados. ' +
          'As últimas informações disponíveis foram mantidas.';

      } else {
        this.error = '';
      }

    } catch (error: unknown) {

      console.error('Erro de atualização:', error);

      this.error =
        'Falha na comunicação com o monitoramento.';

    } finally {

      this.loading = false;
      this.now = Date.now();

      if (!this.destroyed) {

        this.cdr.markForCheck();

        if (requestedLimit !== this.historyLimit) {
          void this.refresh();
        }

      }

    }

  }

  changePeriod(limit: number): void {

    if (this.historyLimit === limit) {
      return;
    }

    this.historyLimit = limit;
    this.history = [];

    this.updateChart();

    void this.refresh();

  }

  // ==========================================
  // CONECTIVIDADE E RISCO
  // ==========================================

  get telemetryAge(): number {

  if (!this.latest) {
    return Infinity;
  }

  return Date.now() - Number(this.latest.timestamp);
}

get isOnline(): boolean {

  const age = this.telemetryAge;

  return Number.isFinite(age) &&
    age >= -5000 &&
    age <= this.offlineThreshold;
}

  get risk(): RiskLevel {

    if (!this.isOnline || !this.hasValidLevel) {
      return 'desconhecido';
    }

    const risk = this.latest?.risk;

    if (
      risk === 'normal' ||
      risk === 'atencao' ||
      risk === 'critico'
    ) {
      return risk;
    }

    return 'desconhecido';

  }

  get riskInfo(): RiskInfo {
    return this.riskDefinitions[this.risk];
  }

  get lastUpdateText(): string {

    if (!this.latest) {
      return 'Aguardando primeira leitura';
    }

    const seconds = Math.max(
      0,
      Math.floor(
        (this.now - this.latest.timestamp) / 1000
      )
    );

    if (!Number.isFinite(seconds)) {
      return 'Horário indisponível';
    }

    if (seconds < 5) {
      return 'Atualizado agora';
    }

    if (seconds < 60) {
      return `Atualizado há ${seconds}s`;
    }

    if (seconds < 3600) {
      return `Atualizado há ${Math.floor(seconds / 60)} min`;
    }

    if (seconds < 86400) {
      return `Atualizado há ${Math.floor(seconds / 3600)}h`;
    }

    return `Atualizado há ${Math.floor(seconds / 86400)} dia(s)`;

  }

  // ==========================================
  // NÍVEL DA ÁGUA
  // ==========================================

  private validLevel(value: unknown): value is number {

    return typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 100;

  }

  get hasValidLevel(): boolean {

    return this.validLevel(this.latest?.level_percent) &&
      this.validLevel(this.latest?.water_level_cm);

  }

  get waterPercent(): number {

    const level = this.latest?.level_percent;

    if (!this.validLevel(level)) {
      return 0;
    }

    return Math.min(100, Math.max(0, level));

  }

  get distanceToCritical(): number | null {

    const level = this.latest?.water_level_cm;

    if (!this.isOnline || !this.validLevel(level)) {
      return null;
    }

    return Math.max(
      0,
      this.criticalLevel - level
    );

  }

  // ==========================================
  // TENDÊNCIA DOS ÚLTIMOS 5 MINUTOS
  // ==========================================

  get trend(): TrendInfo {

    const unknown: TrendInfo = {
      direction: 'unknown',
      label: 'Tendência indisponível',
      description: 'Aguardando histórico recente',
      icon: 'analytics-outline'
    };

    if (!this.isOnline || !this.latest) {
      return unknown;
    }

    const latestLevel = this.latest.water_level_cm;

    if (!this.validLevel(latestLevel)) {
      return unknown;
    }

    const targetTimestamp =
      this.latest.timestamp - 5 * 60 * 1000;

    // Procura a leitura mais próxima de 5 minutos atrás.
    const reference = this.history

      .filter(item =>
        this.validLevel(item.water_level_cm) &&
        Math.abs(item.timestamp - targetTimestamp) <= 15000
      )

      .reduce<Telemetry | null>((closest, item) => {

        if (!closest) {
          return item;
        }

        const currentDistance =
          Math.abs(item.timestamp - targetTimestamp);

        const previousDistance =
          Math.abs(closest.timestamp - targetTimestamp);

        return currentDistance < previousDistance
          ? item
          : closest;

      }, null);

    if (
      !reference ||
      !this.validLevel(reference.water_level_cm)
    ) {
      return unknown;
    }

    const difference =
      latestLevel - reference.water_level_cm;

    if (Math.abs(difference) < 0.5) {

      return {
        direction: 'stable',
        label: 'Nível estável',
        description: 'Nos últimos 5 minutos',
        icon: 'remove-outline'
      };

    }

    const amount = this.formatValue(
      Math.abs(difference), 1
    );

    if (difference > 0) {

      return {
        direction: 'up',
        label: `Subindo ${amount} cm`,
        description: 'Nos últimos 5 minutos',
        icon: 'trending-up-outline'
      };

    }

    return {
      direction: 'down',
      label: `Baixando ${amount} cm`,
      description: 'Nos últimos 5 minutos',
      icon: 'trending-down-outline'
    };

  }

  // ==========================================
  // ESTATÍSTICAS DO HISTÓRICO
  // ==========================================

  private get validLevels(): number[] {

    return this.history

      .map(item => item.water_level_cm)

      .filter(
        (value): value is number =>
          this.validLevel(value)
      );

  }

  get minLevel(): number | null {

    const levels = this.validLevels;

    return levels.length > 0
      ? Math.min(...levels)
      : null;

  }

  get maxLevel(): number | null {

    const levels = this.validLevels;

    return levels.length > 0
      ? Math.max(...levels)
      : null;

  }

  get averageLevel(): number | null {

    const levels = this.validLevels;

    if (levels.length === 0) {
      return null;
    }

    return levels.reduce(
      (sum, level) => sum + level,
      0
    ) / levels.length;

  }

  // ==========================================
  // HISTÓRICO DE ALERTAS
  // ==========================================

  get alerts(): AlertItem[] {

    const alerts: AlertItem[] = [];

    for (let i = 1; i < this.history.length; i++) {

      const previous = this.history[i - 1];
      const current = this.history[i];

      if (previous.risk === current.risk) {
        continue;
      }

      const risk = current.risk;

      const info =
        this.riskDefinitions[risk] ??
        this.riskDefinitions.desconhecido;

      alerts.push({
        timestamp: current.timestamp,
        risk,
        title: info.title,
        description:
          `Nível registrado: ${
            this.formatValue(current.water_level_cm, 1)
          } cm`
      });

    }

    return alerts.reverse().slice(0, 10);

  }

  // ==========================================
  // FORMATAÇÃO
  // ==========================================

  formatValue(
    value: number | null | undefined,
    decimals = 1
  ): string {

    if (
      typeof value !== 'number' ||
      !Number.isFinite(value)
    ) {
      return '--';
    }

    return value.toLocaleString('pt-BR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });

  }

  // ==========================================
  // CHART.JS
  // ==========================================

  private createChart(): void {

    const canvas = this.waterChart.nativeElement;
    const context = canvas.getContext('2d');

    if (!context) {
      return;
    }

    const gradient = context.createLinearGradient(
      0, 0, 0, 320
    );

    gradient.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
    gradient.addColorStop(1, 'rgba(56, 189, 248, 0.01)');

    this.chart = new Chart(context, {

      type: 'line',

      data: {

        labels: [],

        datasets: [

          {
            label: 'Nível da água',
            data: [],
            borderColor: '#38bdf8',
            backgroundColor: gradient,
            borderWidth: 2.5,
            fill: true,
            tension: 0.25,
            pointRadius: 0,
            pointHoverRadius: 5,
            spanGaps: false
          },

          {
            label: 'Atenção',
            data: [],
            borderColor: '#fbbf24',
            borderDash: [6, 5],
            borderWidth: 1,
            pointRadius: 0,
            fill: false
          },

          {
            label: 'Crítico',
            data: [],
            borderColor: '#fb7185',
            borderDash: [6, 5],
            borderWidth: 1,
            pointRadius: 0,
            fill: false
          }

        ]

      },

      options: {

        responsive: true,
        maintainAspectRatio: false,
        animation: false,

        interaction: {
          intersect: false,
          mode: 'index'
        },

        plugins: {

          legend: {
            display: false
          },

          tooltip: {

            backgroundColor: '#0b1524',
            titleColor: '#edf4ff',
            bodyColor: '#c3cddd',
            borderColor: '#334155',
            borderWidth: 1,
            padding: 12,
            displayColors: true,

            filter: item => item.datasetIndex === 0,

            callbacks: {

              label: context => {

                const value = context.parsed.y;

                return value === null
                  ? 'Sem leitura'
                  : `Nível: ${this.formatValue(value, 1)} cm`;

              }

            }

          }

        },

        scales: {

          x: {

            grid: {
              display: false
            },

            border: {
              display: false
            },

            ticks: {
              color: '#91a3bc',
              maxTicksLimit: 7,
              maxRotation: 0,
              font: {
                size: 11
              }
            }

          },

          y: {

            min: 0,
            max: 100,

            border: {
              display: false
            },

            grid: {
              color: 'rgba(145, 163, 188, 0.10)'
            },

            ticks: {

              stepSize: 25,
              color: '#91a3bc',

              font: {
                size: 11
              },

              callback: value => `${value} cm`

            }

          }

        }

      }

    });

  }

  private updateChart(): void {

    if (!this.chart) {
      return;
    }

    const labels: string[] = [];
    const values: (number | null)[] = [];

    let previousTimestamp: number | null = null;

    for (const item of this.history) {

      // Interrompe a linha quando há falhas de transmissão.
      if (
        previousTimestamp !== null &&
        item.timestamp - previousTimestamp > 15000
      ) {
        labels.push('Intervalo sem dados');
        values.push(null);
      }

      labels.push(
        new Date(item.timestamp).toLocaleTimeString(
          'pt-BR',
          {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
          }
        )
      );

      values.push(
        this.validLevel(item.water_level_cm)
          ? item.water_level_cm
          : null
      );

      previousTimestamp = item.timestamp;

    }

    this.chart.data.labels = labels;

    this.chart.data.datasets[0].data = values;

    this.chart.data.datasets[1].data =
      labels.map(() => this.attentionLevel);

    this.chart.data.datasets[2].data =
      labels.map(() => this.criticalLevel);

    this.chart.update('none');

  }

}
