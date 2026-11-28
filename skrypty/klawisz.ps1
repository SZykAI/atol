# Atol (studio SZykAI) — pilnuje JEDNEGO klawisza albo przycisku myszy, którym wywołuje się asystenta SZkrO.
# Czyta stan tylko tego jednego kodu (GetAsyncKeyState) co ok. 30 ms; niczego nie blokuje i nie zapisuje.
# Wypisuje: "gotowy" po starcie, potem "dol" / "gora" przy zmianie.
# Kończy się, gdy zamknięte jest wejście (stdin) albo zniknął proces rodzica.
param(
    [Parameter(Mandatory = $true)][int]$Kod,
    [int]$Rodzic = 0
)

$ErrorActionPreference = 'Stop'

# ta sama lista co w lib/szkro/klawisze.js — inne klawisze (litery, spacja, lewy i prawy przycisk) odrzucamy
$dozwolone = @(4, 5, 6, 19, 45, 93, 145, 161, 163) + @(112..135)
if ($dozwolone -notcontains $Kod) { exit 2 }

Add-Type -Namespace Atol -Name Klawisz -MemberDefinition '[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);'

function Test-Wcisniety { return (([Atol.Klawisz]::GetAsyncKeyState($Kod) -band 0x8000) -ne 0) }

function Write-Linia($tekst) {
    [Console]::Out.WriteLine($tekst)
    [Console]::Out.Flush()
}

# własny StreamReader: [Console]::In.ReadLineAsync() w .NET Framework blokowałby pętlę
$wejscie = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
$czytaj = $wejscie.ReadLineAsync()
$zegar = [System.Diagnostics.Stopwatch]::StartNew()
$nastepnyRodzic = 0
# stan początkowy: klawisz trzymany w chwili startu (np. właśnie ustawiany) nie liczy się jako naciśnięcie
$byl = Test-Wcisniety
Write-Linia 'gotowy'

while ($true) {
    if ($czytaj.IsCompleted) {
        if ($null -eq $czytaj.Result) { break }
        $czytaj = $wejscie.ReadLineAsync()
    }
    if ($Rodzic -gt 0 -and $zegar.ElapsedMilliseconds -ge $nastepnyRodzic) {
        $nastepnyRodzic = $zegar.ElapsedMilliseconds + 1000
        if (-not (Get-Process -Id $Rodzic -ErrorAction SilentlyContinue)) { break }
    }
    $jest = Test-Wcisniety
    if ($jest -ne $byl) {
        $byl = $jest
        if ($jest) { Write-Linia 'dol' } else { Write-Linia 'gora' }
    }
    Start-Sleep -Milliseconds 30
}
