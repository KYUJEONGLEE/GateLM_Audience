# GateLM Audience EC2 deployment

This runbook is intentionally isolated from every existing EC2 instance.

## AWS resources to create

- A new Ubuntu 24.04 LTS EC2 instance named gatelm-audience-demo.
- Recommended size: t3.small, 20 GiB gp3.
- Existing key pair: gatelm-triage-key.
- A new security group named gatelm-audience-demo-sg.
- Inbound SSH 22 from My IP only.
- Inbound HTTP 80 and HTTPS 443 from the audience.
- A new Elastic IP associated only with the new instance.

Do not reuse or modify an existing instance, security group, Elastic IP, Redis, or load balancer.

## Public hostname

For a short-lived demo without a custom domain, set PUBLIC_HOST to <ELASTIC_IP>.sslip.io.
For example, Elastic IP 203.0.113.10 becomes 203.0.113.10.sslip.io.
Caddy obtains and renews the HTTPS certificate automatically.

## First SSH connection

From Windows PowerShell:

~~~powershell
ssh -i C:\key\gatelm-triage-key.pem ubuntu@<NEW_ELASTIC_IP>
~~~

Verify the prompt shows the new instance name before installing anything.

## Install and run

~~~bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 git
sudo usermod -aG docker "$USER"
exit
~~~

Reconnect, then:

~~~bash
git clone --branch feat/audience-interactive-demo https://github.com/KYUJEONGLEE/GateLM_Audience.git
cd GateLM_Audience
cp deploy/env.production.example deploy/env.production
nano deploy/env.production
docker compose --env-file deploy/env.production -f deploy/compose.ec2.yaml up -d --build
docker compose --env-file deploy/env.production -f deploy/compose.ec2.yaml ps
~~~

Only ports 80 and 443 are published. Next.js 3100 and Redis 6379 remain inside Docker networks.

## Verification

~~~bash
curl -fsS "https://<PUBLIC_HOST>/presenter" > /dev/null
docker compose --env-file deploy/env.production -f deploy/compose.ec2.yaml logs --tail=100 app caddy
~~~

Open https://<PUBLIC_HOST>/presenter, create a fresh session, and scan its QR code from a phone.
