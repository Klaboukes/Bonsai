# A second computer for the batches

`scripts/surgery.ts` can hand part of its jobs to another computer in the house, over SSH, and `scripts/batch.ts` does the same for the other scripts that grow trees. Everything is started on the first one. The second only computes: it needs no Git, no npm, no copy of the project and no account anywhere. `scripts/far.ts` says how it works.

The steps are for Windows 10 or 11. Commands for the second computer go into PowerShell as administrator.

## On the second computer, once

1. Install the same version of Node as on the first computer (`node -v` tells which), the 64-bit installer from nodejs.org. Do this before step 2, or restart the service `sshd` afterwards, so that it finds Node.
2. Turn on the SSH server, now and at every start, and let it be reached from the home network only. Windows must know that network as private: Settings, Network.

   ```powershell
   Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0
   Start-Service sshd
   Set-Service sshd -StartupType Automatic
   Set-NetFirewallRule -Name OpenSSH-Server-In-TCP -Profile Private
   ```

3. Note its name and the name of the account:

   ```powershell
   hostname; $env:USERNAME
   ```

4. Keep it from going to sleep while it works: Settings, System, Power.

## The key

On the first computer, make a key without a passphrase, so that scripts can use it. The file without `.pub` is the secret and stays there.

```powershell
New-Item -ItemType Directory -Force "$HOME\.ssh"
ssh-keygen -t ed25519 -f "$HOME\.ssh\bonsai"
```

Show the public half, which is one line and no secret, and bring it over:

```powershell
Get-Content "$HOME\.ssh\bonsai.pub"
```

On the second computer, put that line where the server looks for keys of an account with administrator rights, and close the file to others. For an account without those rights it goes into `.ssh\authorized_keys` in its own folder instead.

```powershell
Add-Content C:\ProgramData\ssh\administrators_authorized_keys 'THE LINE'
icacls C:\ProgramData\ssh\administrators_authorized_keys /inheritance:r /grant "*S-1-5-32-544:F" /grant "*S-1-5-18:F"
```

## On the first computer, once

Add this to the file `.ssh\config` in your own folder, with the names of step 3:

```
Host desktop
  HostName THE-COMPUTER
  User THE-ACCOUNT
  IdentityFile ~/.ssh/bonsai
```

Then try it. The first time it asks whether to trust that computer. It should answer with the version of Node, without asking for a password.

```powershell
ssh desktop node -v
```

When that works, let the second computer take keys only, no passwords. There are two ways to type a password, and both must be off:

```powershell
(Get-Content C:\ProgramData\ssh\sshd_config) -replace '^#?\s*PasswordAuthentication\s.*', "PasswordAuthentication no`r`nKbdInteractiveAuthentication no" | Set-Content C:\ProgramData\ssh\sshd_config
Restart-Service sshd
```

Check it from the first computer. This tries to get in without the key and must be refused with `(publickey)` alone, without `password` or `keyboard-interactive` beside it:

```powershell
ssh -o PreferredAuthentications=none desktop
```

## Use

```powershell
$env:FAR='desktop'; node scripts/surgery.ts
```

`desktop:4` gives it four jobs at once; without a number it gets one less than it has threads. `desktop,hp:3` uses two others: do the steps above on each, with the same key and an entry of its own in `.ssh\config`. `JOBS` still says how many run here. `$env:FAR='0'` keeps all of it here.

Other scripts go through `scripts/batch.ts`, one job for each argument, or for each line of a file with `@file`:

```powershell
$env:FAR='desktop:2'; node scripts/batch.ts "form.ts elm 60 4" "form.ts pine 60 4" "HOW=alone buried.ts juniper 23.4 31"
```

It prints what each job said under a line with its name and where it ran. `NAME=value` before a script holds for that job alone; what is set for the whole batch goes along too. `SIM` and `MESH`, another copy of the sim or the mesh to compare with, go along as a copy. A job with a setting that names a place on this disk (`OUT`, `TREES`, `IN`) stays here, and `JOBS=0` leaves everything else to the other computers. Give a job one tree or one species, since a script that starts processes of its own takes more room there than one job. It is not for timings, as the other computer has another speed, nor for the tests, the builds or anything that needs a browser.

- What a job printed is kept, wherever it ran, and the next one who asks the same of the same code gets it at once (`docs/notes.md`, "What is kept"). When all jobs of a batch are kept the other computers are not even called. `KEPT=0` works everything out again.
- Every batch begins with one tree grown here and on every other computer, compared to the last digit. One that grows another tree, has another version of Node or does not answer is left out, and it says so.
- When a computer falls away, its jobs go back in the row for the rest.
- Jobs there run below normal priority. On a computer that is busy already they hardly move, and the batch waits for them.
- Two batches at once each send their full number of jobs, so give each a smaller one.
- The code is kept there in `bonsai-far` in the folder of the account, about half a megabyte for every version. It may be thrown away at any time that no batch runs.
