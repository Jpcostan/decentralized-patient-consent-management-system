// backend/web3Service.js
// This module will be responsible for:
//  - Loading the ABI
//  - Loading the deployed address
//  - Creating a provider (Hardhat local network)
//  - Creating a contract instance
//  - Exporting these for use in route handlers

const path = require('path');
const { ethers } = require('ethers');

// ----------------------------------------
// Load the ABI from Hardhat artifacts
// ----------------------------------------
const artifactPath = path.join(
  __dirname,
  'artifacts',
  'contracts',
  'PatientConsentManager.sol',
  'PatientConsentManager.json'
);

const contractArtifact = require(artifactPath);

// ----------------------------------------
// Load the deployed contract address
// This comes from deployment.json created by your deploy script
// ----------------------------------------
const deployment = require(path.join(__dirname, 'deployment.json'));

// Depending on how deployment.json is structured, this picks the address
const CONTRACT_ADDRESS =
  process.env.CONSENT_CONTRACT_ADDRESS ||
  deployment.address;

// ----------------------------------------
// Create provider (connected to Hardhat node)
// ----------------------------------------
const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:8545';
const provider = new ethers.JsonRpcProvider(RPC_URL);

// ----------------------------------------
// Create contract instance (read-only for now)
// ----------------------------------------
const contract = new ethers.Contract(
  CONTRACT_ADDRESS,
  contractArtifact.abi,
  provider
);

/**
 * Check whether a provider has active consent for a patient for a given dataType.
 * Uses hasActiveConsent(patient, provider, dataType) → (bool hasConsent, uint256 consentId)
 */
async function getConsentStatus(patient, providerAddress, dataType) {
  // This calls the smart contract view function.
  const [hasConsent, consentId] = await contract.hasActiveConsent(
    patient,
    providerAddress,
    dataType
  );

  // Normalize to JSON-friendly types
  return {
    hasConsent,
    consentId: consentId.toString()
  };
}

// -------------------------------------------------------------
// Get full consent history for a patient (on-chain)
// -------------------------------------------------------------
async function getConsentHistory(patientAddress) {
  if (!ethers.isAddress(patientAddress)) {
    throw new Error('Invalid patient address');
  }

  // 1) Get all consent IDs for this patient
  const consentIds = await contract.getPatientConsents(patientAddress);

  // 2) Load each ConsentRecord from the contract
  const records = await Promise.all(
    consentIds.map(async (id) => {
      const record = await contract.getConsentRecord(id);

      return {
        consentId: id.toString(), // normalize uint256
        patient: record.patientAddress,
        provider: record.providerAddress,
        dataType: record.dataType,
        timestamp: Number(record.timestamp),          // uint256 -> number
        isActive: record.isActive,
        expirationTime: Number(record.expirationTime), // uint256 -> number
        purpose: record.purpose
      };
    })
  );

  return records;
}

// -------------------------------------------------------------
// Get all access requests for a patient (on-chain)
// -------------------------------------------------------------
async function getAccessRequestsForPatient(patientAddress) {
  if (!ethers.isAddress(patientAddress)) {
    throw new Error('Invalid patient address');
  }

  // 1) Get all request IDs for this patient
  const requestIds = await contract.getPatientRequests(patientAddress);

  // 2) Load each AccessRequest from the contract
  const requests = await Promise.all(
    requestIds.map(async (id) => {
      const req = await contract.getAccessRequest(id);

      return {
        requestId: id.toString(),
        requester: req.requester,
        patient: req.patientAddress,
        dataType: req.dataType,
        purpose: req.purpose,
        timestamp: Number(req.timestamp),
        isApproved: req.isApproved,
        isProcessed: req.isProcessed
      };
    })
  );

  return requests;
}

// -------------------------------------------------------------
// Query contract events (ConsentGranted, ConsentRevoked,
// AccessRequested, AccessApproved, AccessDenied)
// -------------------------------------------------------------
// options = {
//   eventName: 'ConsentGranted' | 'ConsentRevoked' | 'AccessRequested' | 'AccessApproved' | 'AccessDenied',
//   fromBlock?: number,
//   toBlock?: number,
//   patient?: string,
//   provider?: string,
//   requester?: string
// }
async function queryContractEvents(options = {}) {
  const {
    eventName,
    fromBlock,
    toBlock,
    patient,
    provider,
    requester
  } = options;

  if (!eventName) {
    throw new Error('eventName is required');
  }

  // Build base filter for the specific event
  let filter;
  switch (eventName) {
    case 'ConsentGranted':
      filter = contract.filters.ConsentGranted();
      break;
    case 'ConsentRevoked':
      filter = contract.filters.ConsentRevoked();
      break;
    case 'AccessRequested':
      filter = contract.filters.AccessRequested();
      break;
    case 'AccessApproved':
      filter = contract.filters.AccessApproved();
      break;
    case 'AccessDenied':
      filter = contract.filters.AccessDenied();
      break;
    default:
      throw new Error(`Unknown event: ${eventName}`);
  }

  const from = typeof fromBlock === 'number' ? fromBlock : 0;
  const to = typeof toBlock === 'number' ? toBlock : 'latest';

  const logs = await contract.queryFilter(filter, from, to);

  // Optional in-memory filtering by addresses
  const filteredLogs = logs.filter((log) => {
    const args = log.args || {};

    if (patient) {
      const lowerPatient = patient.toLowerCase();
      const eventPatient =
        (args.patient && args.patient.toLowerCase && args.patient.toLowerCase()) ||
        (args.patientAddress && args.patientAddress.toLowerCase && args.patientAddress.toLowerCase());

      if (!eventPatient || eventPatient !== lowerPatient) return false;
    }

    if (provider) {
      const lowerProvider = provider.toLowerCase();
      const eventProvider =
        (args.provider && args.provider.toLowerCase && args.provider.toLowerCase()) ||
        (args.providerAddress && args.providerAddress.toLowerCase && args.providerAddress.toLowerCase());

      if (!eventProvider || eventProvider !== lowerProvider) return false;
    }

    if (requester) {
      const lowerRequester = requester.toLowerCase();
      const eventRequester =
        (args.requester && args.requester.toLowerCase && args.requester.toLowerCase());

      if (!eventRequester || eventRequester !== lowerRequester) return false;
    }

    return true;
  });

  // Normalize logs into a clean JSON shape
  return filteredLogs.map((log) => {
    const args = log.args || {};

    return {
      event: log.eventName,
      blockNumber: log.blockNumber,
      transactionHash: log.transactionHash,
      args: {
        consentId: args.consentId ? args.consentId.toString() : undefined,
        requestId: args.requestId ? args.requestId.toString() : undefined,
        patient: args.patient || args.patientAddress || undefined,
        provider: args.provider || args.providerAddress || undefined,
        requester: args.requester || undefined,
        dataType: args.dataType || undefined,
        timestamp: args.timestamp ? Number(args.timestamp) : undefined,
        isApproved: typeof args.isApproved === 'boolean' ? args.isApproved : undefined,
        isProcessed: typeof args.isProcessed === 'boolean' ? args.isProcessed : undefined
      }
    };
  });
}

// ----------------------------------------
// Export basics (no helper functions yet)
// ----------------------------------------
module.exports = {
  provider,
  contract,
  getConsentStatus,
  getConsentHistory,
  getAccessRequestsForPatient,
  queryContractEvents
};
