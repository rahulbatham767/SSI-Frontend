/**
 * Holder API Module (React JavaScript)
 * Covers Credentials Storage, Issue Credential 2.0 Acceptance & Present Proof 2.0 Presentation
 */

import apiClient from './client';
import { ENDPOINTS } from './endpoints';

export const holderApi = {
  // 0. Dashboard Statistics
  async getDashboardStats() {
    const res = await apiClient.get(ENDPOINTS.HOLDER.DASHBOARD_STATS);
    return res.data;
  },

  // 1. Credentials in Wallet
  async getStoredCredentials() {
    const res = await apiClient.get(ENDPOINTS.HOLDER.CREDENTIALS);
    return res.data;
  },

  async getCredentials() {
    return this.getStoredCredentials();
  },

  // Every credential issued to this holder and where it went (phone or server wallet)
  async getCredentialLocations() {
    const res = await apiClient.get(ENDPOINTS.HOLDER.CREDENTIAL_LOCATIONS);
    return res.data;
  },

  async getCredential(credentialId) {
    const res = await apiClient.get(ENDPOINTS.HOLDER.CREDENTIAL_ITEM(credentialId));
    return res.data;
  },

  // Cancellation (revocation) check for one stored document. The backend answers only when the
  // check ran (503 otherwise), so a failure here never means "valid".
  async getCredentialStatus(credentialId) {
    const res = await apiClient.get(ENDPOINTS.HOLDER.VERIFY_STATUS(encodeURIComponent(credentialId)));
    return res.data;
  },

  async deleteCredential(credentialId) {
    const res = await apiClient.delete(ENDPOINTS.HOLDER.CREDENTIAL_ITEM(credentialId));
    return res.data;
  },

  // 2. Credential Offers & Storage (Aries Issue-Credential 2.0)
  async getOffers() {
    const res = await apiClient.get(ENDPOINTS.HOLDER.OFFERS);
    return res.data;
  },

  async acceptOffer(credExId) {
    const res = await apiClient.post(ENDPOINTS.HOLDER.ACCEPT_OFFER(credExId), {});
    return res.data;
  },

  async declineOffer(credExId) {
    const res = await apiClient.post(ENDPOINTS.HOLDER.DECLINE_OFFER(credExId), {});
    return res.data;
  },

  async storeCredential(credExId, payload) {
    const res = await apiClient.post(
      ENDPOINTS.HOLDER.STORE_CREDENTIAL(credExId),
      payload || {}
    );
    return res.data;
  },

  // Compatibility aliases
  async getCredentialExchanges(params) {
    return this.getOffers(params);
  },

  async sendCredentialRequest(credExId, payload) {
    return this.acceptOffer(credExId, payload);
  },

  // 3. Proof Presentation Lifecycle (Aries Present-Proof 2.0)
  async getProofRequests(params) {
    const res = await apiClient.get(ENDPOINTS.HOLDER.PROOF_REQUESTS, { params });
    return res.data;
  },

  async getProofExchanges(params) {
    return this.getProofRequests(params);
  },

  async presentProof(presExId, payload) {
    const res = await apiClient.post(
      ENDPOINTS.HOLDER.PRESENT_PROOF(presExId),
      payload || {}
    );
    return res.data;
  },

  async sendProofPresentation(presExId, payload) {
    return this.presentProof(presExId, payload);
  },

  // Errors are thrown, not turned into success: the caller shows them.
  async declineProofRequest(presExId, reason) {
    const res = await apiClient.post(
      ENDPOINTS.HOLDER.PROOF_REQUEST_DECLINE(presExId),
      { description: reason || "Proof request declined by holder" }
    );
    return res.data;
  },

  async getMatchingCredentials(presExId) {
    const res = await apiClient.get(ENDPOINTS.HOLDER.PROOF_REQUEST_CREDENTIALS(presExId));
    return res.data;
  },

  // 4. Dynamic Credential Intake Form
  async getSchemaIntakeForm(schemaId) {
    const res = await apiClient.get(ENDPOINTS.HOLDER.SCHEMA_INTAKE_FORM(schemaId));
    return res.data;
  },

  async initiateCredentialRequest(schemaId, payload) {
    const res = await apiClient.post(ENDPOINTS.HOLDER.SCHEMA_INITIATE_REQUEST(schemaId), payload);
    return res.data;
  },

  async submitCredentialInputs(schemaId, payload) {
    const res = await apiClient.post(ENDPOINTS.HOLDER.SCHEMA_SUBMIT_INPUTS(schemaId), payload);
    return res.data;
  },

  // What happened in the wallet: documents received or cancelled, sharing, connections (newest first)
  async getActivities() {
    const res = await apiClient.get(ENDPOINTS.HOLDER.ACTIVITIES);
    return res.data;
  },

  // The holder's own document requests (asked for from the directory), newest first
  async getMyCredentialRequests() {
    const res = await apiClient.get(ENDPOINTS.HOLDER.CREDENTIAL_REQUESTS);
    return res.data;
  },

  async cancelMyCredentialRequest(requestId) {
    const res = await apiClient.delete(ENDPOINTS.HOLDER.CREDENTIAL_REQUEST_ITEM(encodeURIComponent(requestId)));
    return res.data;
  },
};

export default holderApi;
