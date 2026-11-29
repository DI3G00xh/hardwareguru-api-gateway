import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer } from 'kafkajs';

export interface BuildSavedEventPayload {
  eventId: string;
  userId: string;
  buildId: string;
  buildName: string;
  consumoEstimadoW: number;
  potenciaFuenteW: number;
  ocurridoEn: string;
}

@Injectable()
export class KafkaService implements OnModuleDestroy {
  private readonly logger = new Logger(KafkaService.name);
  private readonly topic: string;
  private readonly producer: Producer | null = null;
  private connected = false;

  constructor(private readonly configService: ConfigService) {
    this.topic =
      this.configService.get<string>('KAFKA_TOPIC') || 'builds_guardadas';

    const brokersRaw = this.configService.get<string>('KAFKA_BROKERS')?.trim();
    if (!brokersRaw) {
      this.logger.warn(
        'KAFKA_BROKERS no está configurado; publicación de eventos deshabilitada.',
      );
      return;
    }

    const brokers = brokersRaw
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean);

    const clientId =
      this.configService.get<string>('KAFKA_CLIENT_ID') ||
      'api-gateway-producer';

    const kafka = new Kafka({ clientId, brokers });
    this.producer = kafka.producer();
  }

  async publishBuildSaved(event: BuildSavedEventPayload): Promise<void> {
    if (!this.producer) return;

    try {
      if (!this.connected) {
        await this.producer.connect();
        this.connected = true;
      }

      await this.producer.send({
        topic: this.topic,
        messages: [
          {
            key: event.buildId || event.eventId,
            value: JSON.stringify(event),
          },
        ],
      });

      this.logger.log(
        `Evento publicado en '${this.topic}' (buildId=${event.buildId}, consumo=${event.consumoEstimadoW}W, fuente=${event.potenciaFuenteW}W)`,
      );
    } catch (error) {
      this.connected = false;
      this.logger.warn(
        `No se pudo publicar en Kafka (${this.topic}): ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.producer && this.connected) {
      await this.producer.disconnect().catch(() => undefined);
      this.connected = false;
    }
  }
}