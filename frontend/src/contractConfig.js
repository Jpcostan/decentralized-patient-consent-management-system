// src/contractConfig.js
import PatientConsentManagerArtifact from './abi/PatientConsentManager.json';

// In a real app you'd probably inject this via env or backend.
// For the take-home we can default to the latest from deployment.json.
export const CONTRACT_ADDRESS =
  process.env.REACT_APP_CONSENT_CONTRACT_ADDRESS ||
  '0x5FbDB2315678afecb367f032d93F642f64180aa3'; // <-- from backend/deployment.json

export const CONTRACT_ABI = PatientConsentManagerArtifact.abi;
