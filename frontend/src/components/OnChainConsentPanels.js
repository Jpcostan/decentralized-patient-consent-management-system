// src/components/OnChainConsentPanels.js
import React, { useEffect, useState } from 'react';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001';

// Format a unix timestamp (seconds) into a local date/time string
function formatTimestamp(ts) {
  if (!ts) return '-';
  const d = new Date(ts * 1000);
  return d.toLocaleString();
}

// Helper: determine expiration status + label for a consent
function getExpirationStatus(expirationTime) {
  if (!expirationTime || expirationTime === 0) {
    return {
      level: 'none',       // css suffix
      label: 'No expiration',
    };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const diffSeconds = expirationTime - nowSeconds;
  const diffDays = diffSeconds / (24 * 60 * 60);

  if (diffSeconds < 0) {
    return {
      level: 'expired',
      label: 'Expired',
    };
  }

  if (diffDays <= 7) {
    return {
      level: 'soon',
      label: `Expiring soon (~${Math.round(diffDays)}d)`,
    };
  }

  return {
    level: 'active',
    label: `Active (~${Math.round(diffDays)}d left)`,
  };
}

export default function OnChainConsentPanels({ account }) {
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(null);

  const [requests, setRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsError, setRequestsError] = useState(null);

  // Simple local-only status for approve/deny buttons (UI only for now)
  const [localRequestStatus, setLocalRequestStatus] = useState({});

  // NEW: also track when we last refreshed (for showing “live-ish” feel if desired)
  const [lastUpdated, setLastUpdated] = useState(null);

  // “Real-time” style polling: whenever the connected account changes,
  // we immediately fetch history + requests, and then poll every 10s.
  useEffect(() => {
    if (!account) return;

    let intervalId;

    const initialFetch = async () => {
      await Promise.all([
        fetchConsentHistory(account),
        fetchAccessRequests(account),
      ]);
      setLastUpdated(new Date());
    };

    initialFetch();

    // Poll every 10 seconds to simulate real-time event listening
    intervalId = setInterval(async () => {
      await Promise.all([
        fetchConsentHistory(account),
        fetchAccessRequests(account),
      ]);
      setLastUpdated(new Date());
    }, 10000);

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);

  const fetchConsentHistory = async (patientAddress) => {
    try {
      setHistoryLoading(true);
      setHistoryError(null);

      const res = await fetch(
        `${API_BASE_URL}/api/consent/history/${patientAddress}`
      );
      const data = await res.json();

      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch consent history');
      }

      setHistory(data.consents || []);
    } catch (err) {
      console.error('Error fetching consent history:', err);
      setHistoryError(err.message || 'Failed to fetch consent history');
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const fetchAccessRequests = async (patientAddress) => {
    try {
      setRequestsLoading(true);
      setRequestsError(null);

      const res = await fetch(
        `${API_BASE_URL}/api/access-requests/${patientAddress}`
      );
      const data = await res.json();

      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch access requests');
      }

      setRequests(data.requests || []);
    } catch (err) {
      console.error('Error fetching access requests:', err);
      setRequestsError(err.message || 'Failed to fetch access requests');
      setRequests([]);
    } finally {
      setRequestsLoading(false);
    }
  };

  const handleApprove = (idx) => {
    // NOTE: This is UI-only for now. To make this real on-chain, we’ll need to
    // call the appropriate contract write method (e.g. approveAccessRequest)
    // once we confirm the Solidity function names + parameters.
    setLocalRequestStatus((prev) => ({
      ...prev,
      [idx]: 'approved',
    }));
  };

  const handleDeny = (idx) => {
    setLocalRequestStatus((prev) => ({
      ...prev,
      [idx]: 'denied',
    }));
  };

  if (!account) {
    return (
      <div className="onchain-panel onchain-panel--disabled">
        <h2>On-chain Consent Overview</h2>
        <p>Connect your wallet to view blockchain consent history and requests.</p>
      </div>
    );
  }

  return (
    <div className="onchain-panels">
      {/* Consent History */}
      <section className="onchain-panel">
        <div className="panel-header">
          <div>
            <h2>On-chain Consent History</h2>
            {lastUpdated && (
              <small className="panel-subtitle">
                Last updated: {lastUpdated.toLocaleTimeString()}
              </small>
            )}
          </div>
          <button
            type="button"
            onClick={async () => {
              await fetchConsentHistory(account);
              setLastUpdated(new Date());
            }}
            disabled={historyLoading}
          >
            {historyLoading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {historyError && (
          <div className="error-message">
            ⚠️ {historyError}
          </div>
        )}

        {historyLoading && !history.length ? (
          <div className="loading">Loading consent history…</div>
        ) : history.length === 0 ? (
          <p>No on-chain consents found for this patient address.</p>
        ) : (
          <table className="onchain-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Provider</th>
                <th>Data Type</th>
                <th>Purpose</th>
                <th>Active</th>
                <th>Expiration</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {history.map((c, idx) => {
                const { level, label } = getExpirationStatus(c.expirationTime);
                return (
                  <tr key={`${c.consentId}-${idx}`}>
                    <td>{c.consentId}</td>
                    <td>{c.provider}</td>
                    <td>{c.dataType}</td>
                    <td>{c.purpose}</td>
                    <td>{c.isActive ? '✅' : '❌'}</td>
                    <td>
                      {c.expirationTime === 0 ? (
                        'None'
                      ) : (
                        <>
                          <span
                            className={`expiry-badge expiry-badge--${level}`}
                          >
                            {label}
                          </span>
                          <br />
                          <small>{formatTimestamp(c.expirationTime)}</small>
                        </>
                      )}
                    </td>
                    <td>{formatTimestamp(c.timestamp)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Access Requests */}
      <section className="onchain-panel">
        <div className="panel-header">
          <div>
            <h2>Access Requests</h2>
            <small className="panel-subtitle">
              Showing access requests for demo patient:{' '}
              <code>0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266</code>
            </small>
          </div>
          <button
            type="button"
            onClick={async () => {
              await fetchAccessRequests(account);
              setLastUpdated(new Date());
            }}
            disabled={requestsLoading}
          >
            {requestsLoading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {requestsError && (
          <div className="error-message">
            ⚠️ {requestsError}
          </div>
        )}

        {requestsLoading && !requests.length ? (
          <div className="loading">Loading access requests…</div>
        ) : requests.length === 0 ? (
          <p>No pending access requests for this patient address.</p>
        ) : (
          <table className="onchain-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Requester</th>
                <th>Data Type</th>
                <th>Purpose</th>
                <th>Timestamp</th>
                <th>Status (UI-only)</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r, idx) => (
                <tr key={idx}>
                  <td>{idx}</td>
                  <td>{r.requester || r.provider}</td>
                  <td>{r.dataType}</td>
                  <td>{r.purpose}</td>
                  <td>{formatTimestamp(r.timestamp)}</td>
                  <td>{localRequestStatus[idx] || 'pending'}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() => handleApprove(idx)}
                      disabled={localRequestStatus[idx] === 'approved'}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeny(idx)}
                      disabled={localRequestStatus[idx] === 'denied'}
                    >
                      Deny
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <p className="panel-note">
          Note: Approve / Deny here is currently UI-only. Once we confirm the
          exact contract function names for handling access requests, we can wire
          these buttons to real on-chain transactions with proper status
          indicators.
        </p>
      </section>
    </div>
  );
}
