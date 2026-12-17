import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';
import { AppException } from '../errors/app.exception';

/**
 * Jewellery ERP integration — Phase 2 of
 * /Users/a1989/.claude/plans/velvet-painting-kernighan.md: "redemption →
 * real ERP sale". The ERP has no API-key scheme either, so this logs in
 * with a real ERP staff account (see Phase 0/2 of the plan — a "Gold
 * Savings Bridge" user under the ERP's SA_MASTER tenant) exactly like any
 * other ERP client would, and reuses that session's JWT.
 *
 * Only wired up for the one ERP tenant linked today (SA_MASTER / this
 * store's "premium-jewellers" tenant) — see README for the mapping.
 */
@Injectable()
export class ErpBridgeService {
  private readonly logger = new Logger(ErpBridgeService.name);
  private readonly http: AxiosInstance;
  private token: string | null = null;
  private loginPromise: Promise<string> | null = null;

  constructor() {
    this.http = axios.create({ baseURL: process.env.ERP_API_URL || 'http://localhost:5000/api', timeout: 15_000 });
  }

  private async login(): Promise<string> {
    const username = process.env.ERP_BRIDGE_USERNAME;
    const password = process.env.ERP_BRIDGE_PASSWORD;
    const tenantId = process.env.ERP_BRIDGE_TENANT_ID || 'SA_MASTER';
    if (!username || !password) throw new Error('ERP_BRIDGE_USERNAME / ERP_BRIDGE_PASSWORD not configured — see .env.example');
    const { data } = await this.http.post('/auth/login', { username, password, tenantId });
    return data?.data?.token;
  }

  private async getToken(): Promise<string> {
    if (this.token) return this.token;
    if (!this.loginPromise) {
      this.loginPromise = this.login().then((t) => { this.token = t; return t; }).finally(() => { this.loginPromise = null; });
    }
    return this.loginPromise;
  }

  /** Creates a real sale in the ERP for the items the customer is taking, applying the redemption value as a payment line. */
  async createRedemptionSale(input: {
    articleNumbers: string[];
    redemptionAmount: number;
    additionalCashPaid?: number;
    customerName?: string;
    customerMobile?: string;
    redemptionReference: string;
  }): Promise<{ invoiceNumber: string; saleId: number; netPayable: number }> {
    let token = await this.getToken();
    const post = () => this.http.post('/integrations/gold-savings/redemption-sale', input, { headers: { Authorization: `Bearer ${token}` } });
    try {
      const { data } = await post();
      return data.data;
    } catch (err: any) {
      if (err.response?.status === 401) {
        this.token = null;
        token = await this.getToken();
        const { data } = await post();
        return data.data;
      }
      this.logger.error(`ERP redemption-sale call failed: ${err.response?.data?.message || err.message}`);
      throw AppException.unprocessable('ERP_SALE_FAILED', err.response?.data?.message || 'Could not create the matching ERP sale.');
    }
  }

  /** Phase 4: looks up a customer's ERP purchase history by mobile, for GSA's own customer page. Never throws — an unreachable ERP just means no summary to show. */
  async getCustomerPurchaseSummary(mobile: string): Promise<{ found: boolean; customerName?: string; totalPurchaseValue?: string; totalPurchaseCount?: number; lastPurchaseDate?: string | null }> {
    let token = await this.getToken();
    const get = () => this.http.get(`/integrations/gold-savings/customer-summary/${encodeURIComponent(mobile)}`, { headers: { Authorization: `Bearer ${token}` } });
    try {
      const { data } = await get();
      return data.data;
    } catch (err: any) {
      if (err.response?.status === 401) {
        this.token = null;
        token = await this.getToken();
        const { data } = await get();
        return data.data;
      }
      this.logger.warn(`ERP customer-summary lookup failed: ${err.response?.data?.message || err.message}`);
      return { found: false };
    }
  }
}
