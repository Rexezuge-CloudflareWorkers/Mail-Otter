import { ConnectedApplicationDAO } from '@mail-otter/backend-data/dao';
import {
  DIGEST_ALL_SECTIONS,
  DIGEST_CONFIG_KEY_ENABLED,
  DIGEST_CONFIG_KEY_LAST_SENT_AT,
  DIGEST_CONFIG_KEY_SECTIONS,
  DIGEST_CONFIG_KEY_SEND_TIME,
} from '@mail-otter/shared/constants';
import type { DigestConfig } from '@mail-otter/shared/model';
import type { D1Queryable } from '@mail-otter/backend-data/utils';

const SEND_TIME_PATTERN = /^\d{2}:\d{2}$/;
const DIGEST_WINDOW_MINUTES = 10;

class DigestConfigService {
  constructor(private readonly daoOrFactory: ConnectedApplicationDAO | (() => Promise<ConnectedApplicationDAO>)) {}

  private async dao(): Promise<ConnectedApplicationDAO> {
    return typeof this.daoOrFactory === 'function' ? this.daoOrFactory() : this.daoOrFactory;
  }

  // Composition helper so route handlers never import DAOs directly.
  public static forDatabase(db: D1Queryable, masterKey: string): DigestConfigService {
    return new DigestConfigService(new ConnectedApplicationDAO(db, masterKey));
  }

  public async getConfig(applicationId: string): Promise<DigestConfig> {
    const dao = await this.dao();
    const [enabledRaw, sendTime, sectionsRaw, lastSentAt = null] = await Promise.all([
      dao.getProviderConfig(applicationId, DIGEST_CONFIG_KEY_ENABLED),
      dao.getProviderConfig(applicationId, DIGEST_CONFIG_KEY_SEND_TIME),
      dao.getProviderConfig(applicationId, DIGEST_CONFIG_KEY_SECTIONS),
      dao.getProviderConfig(applicationId, DIGEST_CONFIG_KEY_LAST_SENT_AT),
    ]);
    return {
      enabled: enabledRaw === 'true',
      // The DAO returns null for an unset config row, so a parameter default
      // (which only covers undefined) would leak null into the send-time field.
      // eslint-disable-next-line unicorn/prefer-default-parameters
      sendTime: sendTime ?? '08:00',
      sections: sectionsRaw ? (JSON.parse(sectionsRaw) as string[]) : DIGEST_ALL_SECTIONS,
      lastSentAt,
    };
  }

  public async saveConfig(applicationId: string, config: Pick<DigestConfig, 'enabled' | 'sendTime' | 'sections'>): Promise<DigestConfig> {
    const normalizedTime = DigestConfigService.normalizeSendTime(config.sendTime);
    const validSections = config.sections.filter((s) => DIGEST_ALL_SECTIONS.includes(s));
    const dao = await this.dao();
    await Promise.all([
      dao.setProviderConfig(applicationId, DIGEST_CONFIG_KEY_ENABLED, config.enabled ? 'true' : 'false'),
      dao.setProviderConfig(applicationId, DIGEST_CONFIG_KEY_SEND_TIME, normalizedTime),
      dao.setProviderConfig(applicationId, DIGEST_CONFIG_KEY_SECTIONS, JSON.stringify(validSections)),
    ]);
    return this.getConfig(applicationId);
  }

  public async markSent(applicationId: string): Promise<void> {
    const dao = await this.dao();
    await dao.setProviderConfig(applicationId, DIGEST_CONFIG_KEY_LAST_SENT_AT, new Date().toISOString());
  }

  public async isDueToSend(applicationId: string, timeZone: string = 'UTC'): Promise<boolean> {
    const config = await this.getConfig(applicationId);
    if (!config.enabled) return false;

    const now = new Date();
    const localParts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const get = (type: string): string => localParts.find((p) => p.type === type)?.value ?? '00';
    const localHour = Number(get('hour'));
    const localMinute = Number(get('minute'));
    const localDateStr = `${get('year')}-${get('month')}-${get('day')}`;

    const [targetHour, targetMinute] = config.sendTime.split(':').map(Number);
    const currentMinutes = localHour * 60 + localMinute;
    const targetMinutes = targetHour * 60 + targetMinute;
    const inWindow = currentMinutes >= targetMinutes && currentMinutes < targetMinutes + DIGEST_WINDOW_MINUTES;

    if (!inWindow) return false;

    if (config.lastSentAt) {
      const lastSentDate = new Date(config.lastSentAt);
      const lastSentLocalParts = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(lastSentDate);
      const getL = (type: string): string => lastSentLocalParts.find((p) => p.type === type)?.value ?? '00';
      const lastSentDateStr = `${getL('year')}-${getL('month')}-${getL('day')}`;
      if (lastSentDateStr === localDateStr) return false;
    }

    return true;
  }

  private static normalizeSendTime(sendTime: string): string {
    if (!SEND_TIME_PATTERN.test(sendTime)) return '08:00';
    const [h, m] = sendTime.split(':').map(Number);
    return h < 0 || h > 23 || m < 0 || m > 59 ? '08:00' : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}

interface DigestConfigServiceDeps {
  db: D1Queryable;
  masterKey: string;
}

function createDigestConfigService({ db, masterKey }: DigestConfigServiceDeps): DigestConfigService {
  return new DigestConfigService(new ConnectedApplicationDAO(db, masterKey));
}

export { DigestConfigService, createDigestConfigService };
export type { DigestConfigServiceDeps };
