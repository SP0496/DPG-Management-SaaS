<#
.SYNOPSIS
    Repeatable, loopback-guarded API seed script for Phase 4 real-device Android 16 QA.
.DESCRIPTION
    Populates synthetic Owner and Resident test states against an isolated local backend
    (PostgreSQL 16 or in-memory H2) bound to loopback HTTP only. Never prints or persists
    raw OTPs, invitation codes, JWT tokens, or secrets.
#>
[CmdletBinding()]
param(
    [string]$BaseUrl = 'http://127.0.0.1:8083/api/v1',
    [string]$OutputPath = (Join-Path $env:TEMP 'phase4_qa_seed.json'),
    [string]$OwnerPhone = '+919800000001'
)

$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------------------
# 1. Loopback-only BaseUrl guard (T-04-01) and repo-outside OutputPath guard
# ---------------------------------------------------------------------------
try {
    $parsedUri = [System.Uri]::new($BaseUrl)
} catch {
    throw "Invalid BaseUrl format: '$BaseUrl'"
}

if ($parsedUri.Scheme -ne 'http') {
    throw "Refusing non-HTTP BaseUrl scheme '$($parsedUri.Scheme)'. Only local http:// loopback targets are allowed."
}

$allowedHosts = @('127.0.0.1', 'localhost', '::1', '[::1]')
if ($allowedHosts -notcontains $parsedUri.Host.ToLowerInvariant()) {
    throw "Refusing non-loopback host '$($parsedUri.Host)'. seed-phase4-qa.ps1 may only target 127.0.0.1, localhost, or ::1."
}

$normalizedBaseUrl = $BaseUrl.TrimEnd('/')

$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $repoRoot.EndsWith([System.IO.Path]::DirectorySeparatorChar)) {
    $repoRoot = $repoRoot + [System.IO.Path]::DirectorySeparatorChar
}
$resolvedOutputPath = [System.IO.Path]::GetFullPath($OutputPath)
if ($resolvedOutputPath.StartsWith($repoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing OutputPath inside repository root. Place seed JSON outside '$repoRoot' (e.g., `$env:TEMP)."
}

# Use Asia/Kolkata (UTC+05:30) date so dueDate/billingMonth match backend business timezone.
$istNow = [DateTime]::UtcNow.AddMinutes(330)
$today = $istNow.Date
$todayStr = $today.ToString('yyyy-MM-dd')

# ---------------------------------------------------------------------------
# 2. HTTP and in-memory auth helpers (zero secret logging)
# ---------------------------------------------------------------------------
function Get-HttpErrorDetails {
    param($ErrorRecord)
    $statusCode = 0
    $message = 'Request failed'
    try {
        $resp = $ErrorRecord.Exception.Response
        if ($null -ne $resp) {
            if ($null -ne $resp.StatusCode) {
                $statusCode = [int]$resp.StatusCode
            }
            $stream = $resp.GetResponseStream()
            if ($null -ne $stream) {
                $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
                $rawBody = $reader.ReadToEnd()
                $reader.Dispose()
                if (-not [string]::IsNullOrWhiteSpace($rawBody)) {
                    $parsed = $rawBody | ConvertFrom-Json
                    if ($null -ne $parsed.message -and -not [string]::IsNullOrWhiteSpace([string]$parsed.message)) {
                        $message = [string]$parsed.message
                    }
                }
            }
        }
    } catch {
        # Keep sanitized fallback message; never dump raw response bodies or headers.
    }
    if ($message -match 'eyJ[A-Za-z0-9_-]{10,}') {
        $message = '[redacted error message]'
    }
    return [PSCustomObject]@{
        StatusCode = $statusCode
        Message    = $message
    }
}

function Invoke-QaJson {
    param(
        [Parameter(Mandatory = $true)][string]$Method,
        [Parameter(Mandatory = $true)][string]$Path,
        $Body = $null,
        [string]$BearerToken = $null
    )

    $url = "$normalizedBaseUrl$Path"
    $headers = @{
        'Accept' = 'application/json'
    }
    if (-not [string]::IsNullOrWhiteSpace($BearerToken)) {
        $headers['Authorization'] = "Bearer $BearerToken"
    }

    $invokeParams = @{
        Uri         = $url
        Method      = $Method
        Headers     = $headers
        ErrorAction = 'Stop'
    }

    if ($null -ne $Body) {
        $jsonBody = $Body | ConvertTo-Json -Depth 10 -Compress
        $invokeParams['ContentType'] = 'application/json; charset=utf-8'
        $invokeParams['Body'] = [System.Text.Encoding]::UTF8.GetBytes($jsonBody)
    }

    try {
        return Invoke-RestMethod @invokeParams
    } catch {
        $details = Get-HttpErrorDetails -ErrorRecord $_
        $ex = New-Object System.Exception("HTTP $($details.StatusCode) on $Method ${Path}: $($details.Message)")
        $ex.Data['StatusCode'] = $details.StatusCode
        throw $ex
    }
}

function Invoke-QaPlainTextPost {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$BearerToken
    )

    $url = "$normalizedBaseUrl$Path"
    $headers = @{
        'Authorization' = "Bearer $BearerToken"
        'Accept'        = 'text/plain, */*'
    }
    try {
        $resp = Invoke-WebRequest -Uri $url -Method Post -Headers $headers -UseBasicParsing -ErrorAction Stop
        return [string]$resp.Content
    } catch {
        $details = Get-HttpErrorDetails -ErrorRecord $_
        $ex = New-Object System.Exception("HTTP $($details.StatusCode) on POST ${Path}: $($details.Message)")
        $ex.Data['StatusCode'] = $details.StatusCode
        throw $ex
    }
}

function Get-QaSession {
    param(
        [Parameter(Mandatory = $true)][string]$Phone,
        [string]$FullName = $null,
        [string]$InviteCode = $null
    )

    $otpCode = $null
    $localInvite = $InviteCode
    try {
        $reqPayload = @{ phone = $Phone }
        if (-not [string]::IsNullOrWhiteSpace($FullName)) {
            $reqPayload['fullName'] = $FullName
        }
        if (-not [string]::IsNullOrWhiteSpace($localInvite)) {
            $reqPayload['inviteCode'] = $localInvite
        }

        $null = Invoke-QaJson -Method 'POST' -Path '/auth/otp/request' -Body $reqPayload

        $escapedPhone = [System.Uri]::EscapeDataString($Phone)
        $devResp = Invoke-QaJson -Method 'GET' -Path "/dev/auth/otp?phone=$escapedPhone"
        if ($null -eq $devResp -or $null -eq $devResp.data -or [string]::IsNullOrWhiteSpace([string]$devResp.data.otp)) {
            throw "Dev OTP retrieval returned no challenge for $Phone"
        }

        $otpCode = [string]$devResp.data.otp
        $challengeId = [string]$devResp.data.challengeId

        $verifyPayload = @{
            phone       = $Phone
            otp         = $otpCode
            challengeId = $challengeId
        }
        if (-not [string]::IsNullOrWhiteSpace($FullName)) {
            $verifyPayload['fullName'] = $FullName
        }
        if (-not [string]::IsNullOrWhiteSpace($localInvite)) {
            $verifyPayload['inviteCode'] = $localInvite
        }

        $authResp = Invoke-QaJson -Method 'POST' -Path '/auth/otp/verify' -Body $verifyPayload
        if ($null -eq $authResp -or $null -eq $authResp.data -or [string]::IsNullOrWhiteSpace([string]$authResp.data.accessToken)) {
            throw "OTP verification returned no session for $Phone"
        }

        return [PSCustomObject]@{
            userId      = [string]$authResp.data.user.id
            accessToken = [string]$authResp.data.accessToken
        }
    } finally {
        $otpCode = $null
        $localInvite = $null
    }
}

function Get-ResidentInvitedSession {
    param(
        [Parameter(Mandatory = $true)][string]$OwnerToken,
        [Parameter(Mandatory = $true)][string]$ResidentProfileId,
        [Parameter(Mandatory = $true)][string]$Phone,
        [Parameter(Mandatory = $true)][string]$FullName
    )

    # First attempt invite-free login (succeeds on repeat runs when lastLoginAt is already set).
    try {
        return Get-QaSession -Phone $Phone -FullName $FullName
    } catch {
        $statusCode = $_.Exception.Data['StatusCode']
        if ($statusCode -ne 403) {
            throw
        }
    }

    $inviteId = $null
    $secretCode = $null
    try {
        try {
            $invResp = Invoke-QaJson -Method 'POST' -Path "/residents/$ResidentProfileId/invitations" -Body @{} -BearerToken $OwnerToken
            $inviteId = [string]$invResp.data.id
        } catch {
            if ($_.Exception.Data['StatusCode'] -ne 409) {
                throw
            }
            $escaped = [System.Uri]::EscapeDataString($Phone)
            $listResp = Invoke-QaJson -Method 'GET' -Path "/residents/invitations?search=$escaped&size=10" -BearerToken $OwnerToken
            $openInv = $listResp.data.items | Where-Object { $_.phone -eq $Phone -and $_.status -in @('PENDING', 'SENT') } | Select-Object -First 1
            if ($null -eq $openInv) {
                throw "Resident $Phone requires an invitation, but no open invitation could be retrieved."
            }
            $inviteId = [string]$openInv.id
        }

        $secretCode = (Invoke-QaPlainTextPost -Path "/dev/invitations/$inviteId/read" -BearerToken $OwnerToken).Trim()
        if ([string]::IsNullOrWhiteSpace($secretCode)) {
            throw "Mock invitation read returned empty payload for $Phone"
        }

        return Get-QaSession -Phone $Phone -FullName $FullName -InviteCode $secretCode
    } finally {
        $secretCode = $null
    }
}

# ---------------------------------------------------------------------------
# 3. Owner session & profile
# ---------------------------------------------------------------------------
Write-Host "[Phase 4 Seed] Target loopback API: $normalizedBaseUrl"
$ownerSession = Get-QaSession -Phone $OwnerPhone -FullName 'GrihaSutra QA Owner'
$ownerToken = $ownerSession.accessToken

$null = Invoke-QaJson -Method 'PUT' -Path '/owners/me' -BearerToken $ownerToken -Body @{
    businessName = 'GrihaSutra QA Holdings'
    supportPhone = $OwnerPhone
    city         = 'Bengaluru'
    state        = 'Karnataka'
    postalCode   = '560001'
    address      = '42 QA Residency Lane'
}
Write-Host "[Phase 4 Seed] Owner authenticated and profile ensured ($OwnerPhone)."

# ---------------------------------------------------------------------------
# 4. Property, Room 101, and Beds 101-A / 101-B / 101-C
# ---------------------------------------------------------------------------
$propertyName = 'GrihaSutra Executive QA'
$propertiesResp = Invoke-QaJson -Method 'GET' -Path '/properties' -BearerToken $ownerToken
$property = @($propertiesResp.data) | Where-Object { $_.name -eq $propertyName } | Select-Object -First 1
if ($null -eq $property) {
    $createdProp = Invoke-QaJson -Method 'POST' -Path '/properties' -BearerToken $ownerToken -Body @{
        name              = $propertyName
        propertyType      = 'CO_LIVING'
        addressLine1      = '42 QA Residency Lane'
        city              = 'Bengaluru'
        state             = 'Karnataka'
        postalCode        = '560001'
        emergencyContact  = $OwnerPhone
        defaultBillingDay = 1
        gracePeriodDays   = 5
        lateFeeAmount     = 0
    }
    $property = $createdProp.data
    Write-Host "[Phase 4 Seed] Created property '$propertyName'."
} else {
    Write-Host "[Phase 4 Seed] Reusing property '$propertyName'."
}
$propertyId = [string]$property.id

$roomsResp = Invoke-QaJson -Method 'GET' -Path "/rooms?propertyId=$propertyId" -BearerToken $ownerToken
$room = @($roomsResp.data) | Where-Object { $_.roomNumber -eq '101' } | Select-Object -First 1
if ($null -eq $room) {
    $createdRoom = Invoke-QaJson -Method 'POST' -Path '/rooms' -BearerToken $ownerToken -Body @{
        propertyId      = $propertyId
        roomNumber      = '101'
        floorNumber     = 1
        sharingType     = 'TRIPLE'
        baseMonthlyRent = 12000
    }
    $room = $createdRoom.data
    Write-Host "[Phase 4 Seed] Created room '101'."
} else {
    Write-Host "[Phase 4 Seed] Reusing room '101'."
}
$roomId = [string]$room.id

$bedsResp = Invoke-QaJson -Method 'GET' -Path "/rooms/$roomId/beds" -BearerToken $ownerToken
$existingBeds = @($bedsResp.data)
$bedMap = @{}
foreach ($bedCode in @('101-A', '101-B', '101-C')) {
    $bed = $existingBeds | Where-Object { $_.bedCode -eq $bedCode } | Select-Object -First 1
    if ($null -eq $bed) {
        $createdBed = Invoke-QaJson -Method 'POST' -Path "/rooms/$roomId/beds" -BearerToken $ownerToken -Body @{
            bedCode = $bedCode
        }
        $bed = $createdBed.data
    }
    $bedMap[$bedCode] = $bed
}
Write-Host "[Phase 4 Seed] Beds ensured: 101-A, 101-B, 101-C."

# ---------------------------------------------------------------------------
# 5. Synthetic Residents (5 total) & KYC states
# ---------------------------------------------------------------------------
$residentSpecs = @(
    @{ key = 'A'; phone = '+919800000401'; fullName = 'Aarav QA Active';    verifyKyc = $true;  prewarm = $true;  roleTag = 'ACTIVE_OVERDUE_SUBMISSIONS_COMPLAINT' },
    @{ key = 'B'; phone = '+919800000402'; fullName = 'Meera QA Notice';    verifyKyc = $true;  prewarm = $true;  roleTag = 'NOTICE_GIVEN_APPROVED' },
    @{ key = 'C'; phone = '+919800000403'; fullName = 'Priya QA Checkout';  verifyKyc = $true;  prewarm = $true;  roleTag = 'CHECKED_OUT_SETTLED_REFUNDED' },
    @{ key = 'D'; phone = '+919800000404'; fullName = 'Rohan QA Unverified'; verifyKyc = $false; prewarm = $false; roleTag = 'UNVERIFIED_KYC_UNASSIGNED' },
    @{ key = 'T'; phone = '+919800000499'; fullName = 'Temp QA Delete';     verifyKyc = $false; prewarm = $true;  roleTag = 'THROWAWAY_DELETE_ACCOUNT' }
)

$allResidentsResp = Invoke-QaJson -Method 'GET' -Path '/residents' -BearerToken $ownerToken
$existingResidents = @($allResidentsResp.data)
$residentsByKey = @{}
$residentSessions = @{}

foreach ($spec in $residentSpecs) {
    $res = $existingResidents | Where-Object { $_.phone -eq $spec.phone } | Select-Object -First 1
    if ($null -eq $res) {
        $onboarded = Invoke-QaJson -Method 'POST' -Path '/residents' -BearerToken $ownerToken -Body @{
            phone                 = $spec.phone
            fullName              = $spec.fullName
            emergencyContactName  = 'QA Emergency Contact'
            emergencyContactPhone = $OwnerPhone
            permanentAddress      = 'Bengaluru QA Fixture'
            idProofType           = 'AADHAAR'
            idProofLast4          = '4321'
            occupation            = 'Software Engineer QA'
        }
        $res = $onboarded.data
    }

    if ($spec.verifyKyc -and (-not $res.kycVerified)) {
        $verified = Invoke-QaJson -Method 'PATCH' -Path "/residents/$($res.id)/verify-kyc" -BearerToken $ownerToken
        $res = $verified.data
    }

    $residentsByKey[$spec.key] = $res
}

# Pre-warm Residents A, B, C, and Throwaway so subsequent device OTP logins require no invite.
foreach ($spec in $residentSpecs) {
    if ($spec.prewarm) {
        $res = $residentsByKey[$spec.key]
        $residentSessions[$spec.key] = Get-ResidentInvitedSession `
            -OwnerToken $ownerToken `
            -ResidentProfileId ([string]$res.id) `
            -Phone $spec.phone `
            -FullName $spec.fullName
    }
}
Write-Host "[Phase 4 Seed] Residents ensured (5) and invited sessions pre-warmed (A, B, C, Throwaway)."

# ---------------------------------------------------------------------------
# 6. Bookings & Stay Lifecycle
# ---------------------------------------------------------------------------
$bookingsResp = Invoke-QaJson -Method 'GET' -Path '/bookings' -BearerToken $ownerToken
$existingBookings = @($bookingsResp.data)

# Resident A: ACTIVE booking on 101-A
$resA = $residentsByKey['A']
$bookingA = $existingBookings | Where-Object { $_.residentId -eq $resA.userId -and $_.status -in @('ACTIVE', 'NOTICE_GIVEN') } | Select-Object -First 1
if ($null -eq $bookingA) {
    $createdA = Invoke-QaJson -Method 'POST' -Path '/bookings' -BearerToken $ownerToken -Body @{
        residentId            = [string]$resA.userId
        bedId                 = [string]$bedMap['101-A'].id
        checkInDate           = $today.AddDays(-95).ToString('yyyy-MM-dd')
        agreedMonthlyRent     = 12000
        securityDepositAmount = 24000
        depositStatus         = 'PAID'
        reserve               = $false
        includeJoiningDay     = $true
        notes                 = 'QA Phase 4 active stay'
    }
    $bookingA = $createdA.data
}

# Resident B: NOTICE_GIVEN booking with approved departure on 101-B
$resB = $residentsByKey['B']
$bookingB = $existingBookings | Where-Object { $_.residentId -eq $resB.userId -and $_.status -in @('ACTIVE', 'NOTICE_GIVEN') } | Select-Object -First 1
if ($null -eq $bookingB) {
    $createdB = Invoke-QaJson -Method 'POST' -Path '/bookings' -BearerToken $ownerToken -Body @{
        residentId            = [string]$resB.userId
        bedId                 = [string]$bedMap['101-B'].id
        checkInDate           = $today.AddDays(-60).ToString('yyyy-MM-dd')
        agreedMonthlyRent     = 11000
        securityDepositAmount = 22000
        depositStatus         = 'PAID'
        reserve               = $false
        includeJoiningDay     = $true
        notes                 = 'QA Phase 4 notice stay'
    }
    $bookingB = $createdB.data
}

$expectedOutB = $today.AddDays(30).ToString('yyyy-MM-dd')
if ($bookingB.status -eq 'ACTIVE') {
    $resBSession = $residentSessions['B']
    $noticedB = Invoke-QaJson -Method 'PATCH' -Path "/bookings/$($bookingB.id)/notice" -BearerToken $resBSession.accessToken -Body @{
        expectedCheckOutDate = $expectedOutB
        notes                = 'Relocating for work QA'
    }
    $bookingB = $noticedB.data
}

if (-not $bookingB.noticeApproved) {
    $null = Invoke-QaJson -Method 'POST' -Path "/bookings/$($bookingB.id)/stay/review" -BearerToken $ownerToken -Body @{
        expectedCheckOutDate = ([string]$bookingB.expectedCheckOutDate)
        notes                = 'Departure approved QA'
    }
    $bookingB = (Invoke-QaJson -Method 'GET' -Path "/bookings/$($bookingB.id)" -BearerToken $ownerToken).data
}

# Resident C: CHECKED_OUT stay with settlement deduction and recorded refund receipt
$resC = $residentsByKey['C']
$bookingC = $existingBookings | Where-Object { $_.residentId -eq $resC.userId -and $_.status -eq 'CHECKED_OUT' } | Select-Object -First 1
if ($null -eq $bookingC) {
    $bookingC = $existingBookings | Where-Object { $_.residentId -eq $resC.userId -and $_.status -in @('ACTIVE', 'NOTICE_GIVEN') } | Select-Object -First 1
}
if ($null -eq $bookingC) {
    $createdC = Invoke-QaJson -Method 'POST' -Path '/bookings' -BearerToken $ownerToken -Body @{
        residentId            = [string]$resC.userId
        bedId                 = [string]$bedMap['101-C'].id
        checkInDate           = $today.AddDays(-120).ToString('yyyy-MM-dd')
        agreedMonthlyRent     = 10000
        securityDepositAmount = 20000
        depositStatus         = 'PAID'
        reserve               = $false
        includeJoiningDay     = $true
        notes                 = 'QA Phase 4 checked-out stay'
    }
    $bookingC = $createdC.data
}

if ($bookingC.status -in @('ACTIVE', 'NOTICE_GIVEN')) {
    $checkedOutC = Invoke-QaJson -Method 'PATCH' -Path "/bookings/$($bookingC.id)/checkout" -BearerToken $ownerToken -Body @{
        actualCheckOutDate = $todayStr
        depositStatus      = 'PAID'
        notes              = 'Physical checkout completed QA'
    }
    $bookingC = $checkedOutC.data
}

$stayC = (Invoke-QaJson -Method 'GET' -Path "/bookings/$($bookingC.id)/stay" -BearerToken $ownerToken).data
if (-not $stayC.settled) {
    $stayC = (Invoke-QaJson -Method 'POST' -Path "/bookings/$($bookingC.id)/stay/settle" -BearerToken $ownerToken -Body @{
        deductions = @(
            @{
                reason      = 'Deep cleaning fee QA'
                amountPaise = 150000
            }
        )
        notes = 'Inspection completed QA'
    }).data
}

if ([string]::IsNullOrWhiteSpace([string]$stayC.refundReference)) {
    $stayC = (Invoke-QaJson -Method 'POST' -Path "/bookings/$($bookingC.id)/stay/refund" -BearerToken $ownerToken -Body @{
        reference = 'REF-QA-P4-0001'
    }).data
}
$bookingC = (Invoke-QaJson -Method 'GET' -Path "/bookings/$($bookingC.id)" -BearerToken $ownerToken).data

Write-Host "[Phase 4 Seed] Bookings ensured: A=$($bookingA.status), B=$($bookingB.status) (approved=$($bookingB.noticeApproved)), C=$($bookingC.status) (refund=$($stayC.refundReference))."

# ---------------------------------------------------------------------------
# 7. Invoices, explicit OVERDUE transition, and Payment Submissions on Resident A
# ---------------------------------------------------------------------------
$invoicesResp = Invoke-QaJson -Method 'GET' -Path '/invoices' -BearerToken $ownerToken
$existingInvoices = @($invoicesResp.data)

$monthPlain = (Get-Date -Year $today.Year -Month $today.Month -Day 1).AddMonths(-1).ToString('yyyy-MM-dd')
$monthPend  = (Get-Date -Year $today.Year -Month $today.Month -Day 1).ToString('yyyy-MM-dd')
$monthRej   = (Get-Date -Year $today.Year -Month $today.Month -Day 1).AddMonths(-2).ToString('yyyy-MM-dd')

function Ensure-QaInvoice {
    param(
        [string]$BookingId,
        [string]$BillingMonth,
        [decimal]$BaseRent,
        [decimal]$UtilityCharges,
        [string]$DueDate,
        [string]$Notes
    )
    $found = $existingInvoices | Where-Object {
        $_.bookingId -eq $BookingId -and $_.billingMonth -eq $BillingMonth -and $_.status -ne 'CANCELLED'
    } | Select-Object -First 1
    if ($null -ne $found) {
        return $found
    }
    $created = Invoke-QaJson -Method 'POST' -Path '/invoices' -BearerToken $ownerToken -Body @{
        bookingId      = $BookingId
        billingMonth   = $BillingMonth
        baseRent       = $BaseRent
        utilityCharges = $UtilityCharges
        penaltyFee     = 0
        dueDate        = $DueDate
        notes          = $Notes
    }
    return $created.data
}

$invPlain = Ensure-QaInvoice `
    -BookingId ([string]$bookingA.id) `
    -BillingMonth $monthPlain `
    -BaseRent 12000 `
    -UtilityCharges 0 `
    -DueDate $today.AddDays(-35).ToString('yyyy-MM-dd') `
    -Notes 'QA Phase 4 plain overdue invoice'

$invPend = Ensure-QaInvoice `
    -BookingId ([string]$bookingA.id) `
    -BillingMonth $monthPend `
    -BaseRent 12000 `
    -UtilityCharges 500 `
    -DueDate $today.AddDays(-10).ToString('yyyy-MM-dd') `
    -Notes 'QA Phase 4 overdue invoice with pending UTR'

$invRej = Ensure-QaInvoice `
    -BookingId ([string]$bookingA.id) `
    -BillingMonth $monthRej `
    -BaseRent 12000 `
    -UtilityCharges 0 `
    -DueDate $today.AddDays(-65).ToString('yyyy-MM-dd') `
    -Notes 'QA Phase 4 overdue invoice with rejected UTR'

# Evaluate dueDate + gracePeriodDays (5) < today to transition past-due invoices to literal OVERDUE.
$null = Invoke-QaJson -Method 'POST' -Path '/invoices/mark-overdue' -BearerToken $ownerToken

$resAToken = $residentSessions['A'].accessToken
$subsResp = Invoke-QaJson -Method 'GET' -Path '/payments/submissions' -BearerToken $ownerToken
$existingSubs = @($subsResp.data)

$subPend = $existingSubs | Where-Object { $_.utrReference -eq 'UTR-QA-P4-PEND' } | Select-Object -First 1
if ($null -eq $subPend) {
    $subPend = (Invoke-QaJson -Method 'POST' -Path '/payments/submissions' -BearerToken $resAToken -Body @{
        invoiceId      = [string]$invPend.id
        paymentMethod  = 'UPI_MANUAL'
        amount         = 12500
        utrReference   = 'UTR-QA-P4-PEND'
        payerUpiId     = 'aarav.qa@upi'
        payerName      = 'Aarav QA Active'
        paymentDate    = $todayStr
        idempotencyKey = 'qa-p4-pending-utr-001'
        notes          = 'QA Phase 4 pending manual UTR submission'
    }).data
}

$subRej = $existingSubs | Where-Object { $_.utrReference -eq 'UTR-QA-P4-REJ1' } | Select-Object -First 1
if ($null -eq $subRej) {
    $subRej = (Invoke-QaJson -Method 'POST' -Path '/payments/submissions' -BearerToken $resAToken -Body @{
        invoiceId      = [string]$invRej.id
        paymentMethod  = 'UPI_MANUAL'
        amount         = 12000
        utrReference   = 'UTR-QA-P4-REJ1'
        payerUpiId     = 'aarav.qa@upi'
        payerName      = 'Aarav QA Active'
        paymentDate    = $todayStr
        idempotencyKey = 'qa-p4-rejected-utr-001'
        notes          = 'QA Phase 4 rejected manual UTR submission'
    }).data
}

if ($subRej.status -eq 'PENDING_VERIFICATION') {
    $subRej = (Invoke-QaJson -Method 'POST' -Path "/payments/submissions/$($subRej.id)/reject" -BearerToken $ownerToken -Body @{
        reason = 'UTR not found in bank statement QA'
    }).data
}

# Re-read invoices and assert literal OVERDUE statuses.
$refreshedInvoices = @((Invoke-QaJson -Method 'GET' -Path '/invoices' -BearerToken $ownerToken).data)
$invPlainRef = $refreshedInvoices | Where-Object { $_.id -eq $invPlain.id } | Select-Object -First 1
$invPendRef  = $refreshedInvoices | Where-Object { $_.id -eq $invPend.id }  | Select-Object -First 1
$invRejRef   = $refreshedInvoices | Where-Object { $_.id -eq $invRej.id }   | Select-Object -First 1

if ($invPlainRef.status -ne 'OVERDUE') {
    throw "Expected plain overdue invoice ($($invPlainRef.invoiceNumber)) to have status OVERDUE, got '$($invPlainRef.status)'."
}
if ($invPendRef.status -ne 'OVERDUE') {
    throw "Expected pending-UTR overdue invoice ($($invPendRef.invoiceNumber)) to have status OVERDUE, got '$($invPendRef.status)'."
}

$overdueCount = @($refreshedInvoices | Where-Object { $_.status -eq 'OVERDUE' }).Count
Write-Host "[Phase 4 Seed] Invoices ensured (literal OVERDUE count=$overdueCount) and submissions seeded (PENDING_VERIFICATION, REJECTED)."

# ---------------------------------------------------------------------------
# 8. Complaint & Notifications verification
# ---------------------------------------------------------------------------
$complaintTitle = 'Bathroom tap leaking QA'
$resAComplaints = @((Invoke-QaJson -Method 'GET' -Path '/complaints' -BearerToken $resAToken).data)
$complaint = $resAComplaints | Where-Object { $_.title -eq $complaintTitle } | Select-Object -First 1
if ($null -eq $complaint) {
    $complaint = (Invoke-QaJson -Method 'POST' -Path '/complaints' -BearerToken $resAToken -Body @{
        title       = $complaintTitle
        description = 'Steady drip from washbasin tap in room 101 QA fixture.'
        category    = 'PLUMBING'
        priority    = 'HIGH'
    }).data
}

$ownerNotifs = @((Invoke-QaJson -Method 'GET' -Path '/notifications' -BearerToken $ownerToken).data)
$resANotifs  = @((Invoke-QaJson -Method 'GET' -Path '/notifications' -BearerToken $resAToken).data)
if ($ownerNotifs.Count -lt 1) {
    throw 'Expected Owner notifications list to be non-empty after seeding.'
}
if ($resANotifs.Count -lt 1) {
    throw 'Expected Resident A notifications list to be non-empty after seeding.'
}

# ---------------------------------------------------------------------------
# 9. Owner Dashboard assertions (QA-02 / D-05) and sanitized summary JSON
# ---------------------------------------------------------------------------
$dash = (Invoke-QaJson -Method 'GET' -Path '/owners/dashboard' -BearerToken $ownerToken).data
if ($dash.occupiedBeds -lt 2) { throw "Dashboard occupiedBeds expected >= 2, got $($dash.occupiedBeds)" }
if ($dash.activeBookings -lt 2) { throw "Dashboard activeBookings expected >= 2 (ACTIVE + NOTICE_GIVEN), got $($dash.activeBookings)" }
if ($dash.noticeGivenCount -lt 1) { throw "Dashboard noticeGivenCount expected >= 1, got $($dash.noticeGivenCount)" }
if ($dash.pendingVerificationCount -lt 1) { throw "Dashboard pendingVerificationCount expected >= 1, got $($dash.pendingVerificationCount)" }
if ($dash.openComplaintsCount -lt 1) { throw "Dashboard openComplaintsCount expected >= 1, got $($dash.openComplaintsCount)" }

$summary = [ordered]@{
    backendBaseUrl         = $normalizedBaseUrl
    seededAtUtc            = [DateTime]::UtcNow.ToString('o')
    ownerPhone             = $OwnerPhone
    propertyId             = $propertyId
    propertyName           = [string]$property.name
    roomId                 = $roomId
    roomNumber             = [string]$room.roomNumber
    beds                   = @('101-A', '101-B', '101-C') | ForEach-Object {
        [ordered]@{
            bedCode = $_
            id      = [string]$bedMap[$_].id
        }
    }
    residents              = @($residentSpecs | ForEach-Object {
        $r = $residentsByKey[$_.key]
        [ordered]@{
            key         = $_.key
            fullName    = [string]$r.fullName
            phone       = [string]$r.phone
            userId      = [string]$r.userId
            profileId   = [string]$r.id
            kycVerified = [bool]$r.kycVerified
            prewarmed   = [bool]$_.prewarm
            roleTag     = $_.roleTag
        }
    })
    throwawayResidentPhone = '+919800000499'
    bookings               = @(
        [ordered]@{
            residentKey          = 'A'
            bookingId            = [string]$bookingA.id
            status               = [string]$bookingA.status
            noticeApproved       = [bool]$bookingA.noticeApproved
            depositStatus        = [string]$bookingA.depositStatus
        },
        [ordered]@{
            residentKey          = 'B'
            bookingId            = [string]$bookingB.id
            status               = [string]$bookingB.status
            noticeApproved       = [bool]$bookingB.noticeApproved
            expectedCheckOutDate = [string]$bookingB.expectedCheckOutDate
            depositStatus        = [string]$bookingB.depositStatus
        },
        [ordered]@{
            residentKey          = 'C'
            bookingId            = [string]$bookingC.id
            status               = [string]$bookingC.status
            settled              = [bool]$stayC.settled
            depositStatus        = [string]$bookingC.depositStatus
            refundPaise          = [long]$stayC.refundPaise
            refundReference      = [string]$stayC.refundReference
            deductionCount       = @($stayC.deductions).Count
        }
    )
    invoices               = @($invPlainRef, $invPendRef, $invRejRef) | ForEach-Object {
        [ordered]@{
            id            = [string]$_.id
            invoiceNumber = [string]$_.invoiceNumber
            billingMonth  = [string]$_.billingMonth
            dueDate       = [string]$_.dueDate
            status        = [string]$_.status
            totalAmount   = [decimal]$_.totalAmount
        }
    }
    submissions            = @($subPend, $subRej) | ForEach-Object {
        [ordered]@{
            id              = [string]$_.id
            invoiceId       = [string]$_.invoiceId
            utrReference    = [string]$_.utrReference
            status          = [string]$_.status
            amount          = [decimal]$_.amount
            rejectionReason = if ($null -ne $_.rejectionReason) { [string]$_.rejectionReason } else { $null }
        }
    }
    complaint              = [ordered]@{
        id       = [string]$complaint.id
        title    = [string]$complaint.title
        category = [string]$complaint.category
        priority = [string]$complaint.priority
        status   = [string]$complaint.status
    }
    notificationCounts     = [ordered]@{
        owner     = $ownerNotifs.Count
        residentA = $resANotifs.Count
    }
    dashboardSnapshot      = [ordered]@{
        occupiedBeds             = [long]$dash.occupiedBeds
        activeBookings           = [long]$dash.activeBookings
        noticeGivenCount         = [long]$dash.noticeGivenCount
        pendingVerificationCount = [long]$dash.pendingVerificationCount
        openComplaintsCount      = [long]$dash.openComplaintsCount
        overdueInvoicesCount     = [long]$dash.overdueInvoicesCount
        pendingKycCount          = [long]$dash.pendingKycCount
    }
}

$summaryJson = $summary | ConvertTo-Json -Depth 10
if ($summaryJson -match 'eyJ[A-Za-z0-9_-]{10,}|"(accessToken|refreshToken|otp|inviteCode|secret)"\s*:') {
    throw 'Safety assertion failed: sanitized summary JSON matched a forbidden credential pattern.'
}

$outDir = Split-Path -Parent $resolvedOutputPath
if (-not [string]::IsNullOrWhiteSpace($outDir) -and -not (Test-Path -LiteralPath $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}
[System.IO.File]::WriteAllText($resolvedOutputPath, $summaryJson, [System.Text.UTF8Encoding]::new($false))

Write-Host ''
Write-Host '=== Phase 4 QA Seed Summary ==='
Write-Host "Output File        : $resolvedOutputPath"
Write-Host "Owner Phone        : $OwnerPhone"
Write-Host "Property / Room    : $propertyName / Room 101 (101-A, 101-B, 101-C)"
Write-Host "Active / Notice    : $($dash.activeBookings) activeBookings ($($dash.noticeGivenCount) NOTICE_GIVEN), $($dash.occupiedBeds) occupiedBeds"
Write-Host "Overdue Invoices   : $overdueCount literal OVERDUE (dashboard overdueInvoicesCount=$($dash.overdueInvoicesCount))"
Write-Host "Submissions        : $($subPend.utrReference) [$($subPend.status)], $($subRej.utrReference) [$($subRej.status)]"
Write-Host "Checked-out Refund : $($stayC.refundReference) (refundPaise=$($stayC.refundPaise))"
Write-Host "Complaint / Notifs : OPEN=$($dash.openComplaintsCount), ownerNotifs=$($ownerNotifs.Count), residentANotifs=$($resANotifs.Count)"
Write-Host 'Resident Phones    : A=+919800000401, B=+919800000402, C=+919800000403, D=+919800000404 (unverified), Throwaway=+919800000499'
Write-Host '[Phase 4 Seed] COMPLETE'
