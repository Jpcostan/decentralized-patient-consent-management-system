// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title PatientConsentManager
 * @dev Smart contract for managing patient consent and data access permissions.
 *      This version includes:
 *        - batch consent operations
 *        - stricter expiration handling
 *        - enhanced access request approval workflow
 *        - additional validation and minor gas optimizations
 */
contract PatientConsentManager {
    // Struct to represent a consent record
    struct ConsentRecord {
        address patientAddress;
        address providerAddress;
        string dataType; // e.g., "medical_records", "diagnostic_data", "genetic_data"
        uint256 timestamp;
        bool isActive;
        uint256 expirationTime; // 0 means no expiration
        string purpose; // e.g., "treatment", "research", "analytics"
    }

    // Struct to represent a data access request
    struct AccessRequest {
        address requester;
        address patientAddress;
        string dataType;
        string purpose;
        uint256 timestamp;
        bool isApproved;
        bool isProcessed;
    }

    // Mapping from consent ID to consent record
    mapping(uint256 => ConsentRecord) public consentRecords;

    // Mapping from patient address to array of consent IDs
    mapping(address => uint256[]) public patientConsents;

    // Mapping from provider address to array of consent IDs
    mapping(address => uint256[]) public providerConsents;

    // Mapping from request ID to access request
    mapping(uint256 => AccessRequest) public accessRequests;

    // Mapping from patient address to array of request IDs
    mapping(address => uint256[]) public patientRequests;

    // Counters
    uint256 public consentCounter;
    uint256 public requestCounter;

    // Events
    event ConsentGranted(
        uint256 indexed consentId,
        address indexed patient,
        address indexed provider,
        string dataType,
        uint256 timestamp
    );

    event ConsentRevoked(
        uint256 indexed consentId,
        address indexed patient,
        uint256 timestamp
    );

    event AccessRequested(
        uint256 indexed requestId,
        address indexed requester,
        address indexed patient,
        string dataType,
        uint256 timestamp
    );

    event AccessApproved(
        uint256 indexed requestId,
        address indexed patient,
        uint256 timestamp
    );

    event AccessDenied(
        uint256 indexed requestId,
        address indexed patient,
        uint256 timestamp
    );

    // NEW: Event for batch consent operations to help the backend pick up
    // and correlate multiple consents with a single transaction.
    event BatchConsentGranted(
        address indexed patient,
        uint256[] consentIds,
        uint256 timestamp
    );

    // -------------------------------------------------------------------------
    // Internal helpers (NEW: factor common logic + validation)
    // -------------------------------------------------------------------------

    /**
     * @dev Internal helper to validate common consent input fields.
     * @notice Adds stronger input validation vs original version:
     *         - prevents zero provider
     *         - prevents self-consent (patient == provider)
     *         - prevents empty strings
     *         - ensures expiration is either 0 or in the future
     *         This improves security and data quality.
     */
    function _validateConsentInputs(
        address provider,
        string memory dataType,
        uint256 expirationTime,
        string memory purpose
    ) internal view {
        require(provider != address(0), "Invalid provider address");
        require(provider != msg.sender, "Cannot grant consent to self");
        require(bytes(dataType).length > 0, "DataType cannot be empty");
        require(bytes(purpose).length > 0, "Purpose cannot be empty");
        // NEW: enforce sensible expiration semantics (no backdated expiry).
        if (expirationTime != 0) {
            require(
                expirationTime > block.timestamp,
                "Expiration must be in the future"
            );
        }
    }

    /**
     * @dev Internal helper to create and store a consent record.
     * @notice This refactors the original consent creation into a shared helper.
     *         Benefit: avoids duplicated logic in single and batch grant functions
     *         and guarantees consistent behavior/events.
     */
    function _createConsent(
        address patient,
        address provider,
        string memory dataType,
        uint256 expirationTime,
        string memory purpose
    ) internal returns (uint256 consentId) {
        consentId = consentCounter++;

        consentRecords[consentId] = ConsentRecord({
            patientAddress: patient,
            providerAddress: provider,
            dataType: dataType,
            timestamp: block.timestamp,
            isActive: true,
            expirationTime: expirationTime,
            purpose: purpose
        });

        patientConsents[patient].push(consentId);
        providerConsents[provider].push(consentId);

        emit ConsentGranted(
            consentId,
            patient,
            provider,
            dataType,
            block.timestamp
        );
    }

    // -------------------------------------------------------------------------
    // Core consent management
    // -------------------------------------------------------------------------

    /**
     * @dev Grant consent for data access
     * @param provider The address of the healthcare provider
     * @param dataType The type of data being consented to
     * @param expirationTime Unix timestamp when consent expires (0 for no expiration)
     * @param purpose The purpose for which data will be used
     *
     * CHANGED: Now calls _validateConsentInputs() to add stronger validation,
     *          and delegates creation to _createConsent() for code reuse.
     */
    function grantConsent(
        address provider,
        string memory dataType,
        uint256 expirationTime,
        string memory purpose
    ) public returns (uint256) {
        _validateConsentInputs(provider, dataType, expirationTime, purpose);
        return _createConsent(msg.sender, provider, dataType, expirationTime, purpose);
    }

    /**
     * @dev Batch grant multiple consents in a single transaction.
     * @param providers Array of provider addresses
     * @param dataTypes Array of data types
     * @param expirationTimes Array of expiration timestamps (0 for no expiration)
     * @param purposes Array of purposes
     * @return consentIds Array of newly created consent IDs
     *
     * NEW: This satisfies the "batch operations" requirement from the spec.
     *      Benefits:
     *        - fewer transactions for multiple consents
     *        - better UX & gas amortization
     */
    function batchGrantConsent(
        address[] memory providers,
        string[] memory dataTypes,
        uint256[] memory expirationTimes,
        string[] memory purposes
    ) public returns (uint256[] memory consentIds) {
        uint256 len = providers.length;
        require(
            len == dataTypes.length &&
            len == expirationTimes.length &&
            len == purposes.length,
            "Array length mismatch"
        );
        require(len > 0, "Empty batch");

        consentIds = new uint256[](len);

        for (uint256 i = 0; i < len; ) {
            // Reuse shared validation logic for each entry
            _validateConsentInputs(
                providers[i],
                dataTypes[i],
                expirationTimes[i],
                purposes[i]
            );
            consentIds[i] = _createConsent(
                msg.sender,
                providers[i],
                dataTypes[i],
                expirationTimes[i],
                purposes[i]
            );

            // NEW: unchecked increment is safe here (len bounded) and saves gas.
            unchecked {
                ++i;
            }
        }

        emit BatchConsentGranted(msg.sender, consentIds, block.timestamp);
    }

    /**
     * @dev Revoke a previously granted consent
     * @param consentId The ID of the consent to revoke
     *
     * Same logic as original, but now works seamlessly with batch-created consents too.
     */
    function revokeConsent(uint256 consentId) public {
        ConsentRecord storage consent = consentRecords[consentId];
        require(consent.patientAddress == msg.sender, "Only patient can revoke consent");
        require(consent.isActive, "Consent is already inactive");

        consent.isActive = false;

        emit ConsentRevoked(consentId, msg.sender, block.timestamp);
    }

    /**
     * @dev Helper: check if a consent is expired based solely on its expirationTime.
     * @param consentId The ID of the consent
     * @return expired True if consent has an expiration and it is in the past
     *
     * NEW: Explicit helper around expiration.
     *      Benefit: makes it easier for backend/frontend to query expiration
     *      state directly without re-implementing logic off-chain.
     */
    function isConsentExpired(uint256 consentId) public view returns (bool expired) {
        ConsentRecord memory consent = consentRecords[consentId];
        if (consent.expirationTime == 0) {
            return false;
        }
        return consent.expirationTime <= block.timestamp;
    }

    /**
     * @dev Check if a provider has active consent for specific data type
     * @param patient The address of the patient
     * @param provider The address of the provider
     * @param dataType The type of data to check
     * @return hasConsent Whether active consent exists
     * @return consentId The ID of the consent if found
     *
     * CHANGED:
     *   - Uses `storage` for patientConsents instead of `memory`
     *     to avoid copying the entire array (gas optimization).
     *   - Explicitly keeps expiration and isActive checks as before.
     */
    function hasActiveConsent(
        address patient,
        address provider,
        string memory dataType
    ) public view returns (bool hasConsent, uint256 consentId) {
        // NEW: use storage reference for cheaper reads (no full array copy).
        uint256[] storage consents = patientConsents[patient];

        for (uint256 i = 0; i < consents.length; i++) {
            ConsentRecord memory consent = consentRecords[consents[i]];
            if (
                consent.providerAddress == provider &&
                keccak256(bytes(consent.dataType)) == keccak256(bytes(dataType)) &&
                consent.isActive &&
                (consent.expirationTime == 0 || consent.expirationTime > block.timestamp)
            ) {
                return (true, consents[i]);
            }
        }

        return (false, 0);
    }

    /**
     * @dev Get all consent IDs for a patient
     * @param patient The address of the patient
     * @return Array of consent IDs
     *
     * Unchanged from original.
     */
    function getPatientConsents(address patient) public view returns (uint256[] memory) {
        return patientConsents[patient];
    }

    /**
     * @dev Get consent record details
     * @param consentId The ID of the consent
     * @return ConsentRecord The consent record
     *
     * Unchanged from original.
     */
    function getConsentRecord(uint256 consentId) public view returns (ConsentRecord memory) {
        return consentRecords[consentId];
    }

    // -------------------------------------------------------------------------
    // Access request workflow
    // -------------------------------------------------------------------------

    /**
     * @dev Request access to patient data
     * @param patient The address of the patient
     * @param dataType The type of data being requested
     * @param purpose The purpose for which data is needed
     *
     * Mostly same as original, but error messages now harmonize with the rest.
     */
    function requestAccess(
        address patient,
        string memory dataType,
        string memory purpose
    ) public returns (uint256) {
        require(patient != address(0), "Invalid patient address");
        require(patient != msg.sender, "Cannot request access from self");
        require(bytes(dataType).length > 0, "DataType cannot be empty");
        require(bytes(purpose).length > 0, "Purpose cannot be empty");

        uint256 requestId = requestCounter++;

        accessRequests[requestId] = AccessRequest({
            requester: msg.sender,
            patientAddress: patient,
            dataType: dataType,
            purpose: purpose,
            timestamp: block.timestamp,
            isApproved: false,
            isProcessed: false
        });

        patientRequests[patient].push(requestId);

        emit AccessRequested(
            requestId,
            msg.sender,
            patient,
            dataType,
            block.timestamp
        );

        return requestId;
    }

    /**
     * @dev Approve or deny an access request (core handler).
     * @param requestId The ID of the access request
     * @param approved Whether to approve the request
     *
     * CHANGED:
     *   - Adds a check that the request exists (`patientAddress != address(0)`).
     *   - Keeps `isProcessed` guard to enforce single decision.
     *   - Enforces that only the patient for that request can respond.
     *   These strengthen the access request workflow semantics.
     */
    function respondToAccessRequest(
        uint256 requestId,
        bool approved
    ) public {
        AccessRequest storage request = accessRequests[requestId];
        require(request.patientAddress != address(0), "Unknown request");
        require(!request.isProcessed, "Request already processed");
        require(request.patientAddress == msg.sender, "Only patient can respond to request");

        request.isProcessed = true;
        request.isApproved = approved;

        if (approved) {
            emit AccessApproved(requestId, msg.sender, block.timestamp);
        } else {
            emit AccessDenied(requestId, msg.sender, block.timestamp);
        }
    }

    /**
     * @dev Explicitly approve an access request (convenience wrapper).
     *
     * NEW: These small wrappers make the intent clearer at the API level,
     *      and are nice for frontend/backend code readability.
     */
    function approveAccessRequest(uint256 requestId) external {
        respondToAccessRequest(requestId, true);
    }

    /**
     * @dev Explicitly deny an access request (convenience wrapper).
     */
    function denyAccessRequest(uint256 requestId) external {
        respondToAccessRequest(requestId, false);
    }

    /**
     * @dev Get all request IDs for a patient
     * @param patient The address of the patient
     * @return Array of request IDs
     *
     * Same behavior as original.
     */
    function getPatientRequests(address patient) public view returns (uint256[] memory) {
        return patientRequests[patient];
    }

    /**
     * @dev Get only pending request IDs for a patient.
     *
     * NEW: Helper that surfaces "pending access requests" directly,
     *      which is exactly what a UI / backend will typically show
     *      in an approval dashboard.
     */
    function getPendingRequests(address patient) external view returns (uint256[] memory) {
        uint256[] storage allIds = patientRequests[patient];
        uint256 len = allIds.length;

        // First pass: count pending
        uint256 pendingCount;
        for (uint256 i = 0; i < len; i++) {
            if (!accessRequests[allIds[i]].isProcessed) {
                pendingCount++;
            }
        }

        // Second pass: collect pending IDs
        uint256[] memory pending = new uint256[](pendingCount);
        uint256 index;
        for (uint256 i = 0; i < len; i++) {
            if (!accessRequests[allIds[i]].isProcessed) {
                pending[index] = allIds[i];
                index++;
            }
        }

        return pending;
    }

    /**
     * @dev Get access request details
     * @param requestId The ID of the request
     * @return AccessRequest The access request
     *
     * Unchanged from original.
     */
    function getAccessRequest(uint256 requestId) public view returns (AccessRequest memory) {
        return accessRequests[requestId];
    }
}
