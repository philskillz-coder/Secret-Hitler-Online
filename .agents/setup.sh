#!/usr/bin/env bash
set -euo pipefail

# Install OpenJDK 17 if not already present (required by Gradle 7.4.2 wrapper)
if [ ! -d /usr/lib/jvm/java-17-openjdk-amd64 ]; then
  sudo DEBIAN_FRONTEND=noninteractive apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openjdk-17-jdk
fi

# Persist JAVA_HOME in ~/.bashrc for non-interactive and interactive shells
sed -i '/case \$- in/,/esac/d' ~/.bashrc 2>/dev/null || true
grep -qxF 'export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64' ~/.bashrc || echo 'export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64' >> ~/.bashrc
grep -qxF 'export PATH="$JAVA_HOME/bin:$PATH"' ~/.bashrc || echo 'export PATH="$JAVA_HOME/bin:$PATH"' >> ~/.bashrc

export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export PATH="$JAVA_HOME/bin:$PATH"

# Configure Gradle to use Google's Maven Central mirror to avoid HTTP 429 rate-limiting
mkdir -p ~/.gradle/init.d
cat > ~/.gradle/init.d/maven-central-mirror.gradle <<'EOF'
def googleMavenMirror = "https://maven-central.storage-download.googleapis.com/maven2"

beforeSettings { settings ->
    settings.pluginManagement.repositories {
        maven {
            name = "GoogleMavenCentralMirror"
            url = googleMavenMirror
        }
        gradlePluginPortal()
    }
}

allprojects {
    buildscript {
        repositories {
            maven {
                name = "GoogleMavenCentralMirror"
                url = googleMavenMirror
            }
            all { ArtifactRepository repo ->
                if (repo instanceof MavenArtifactRepository) {
                    def url = repo.url.toString()
                    if (url.startsWith("https://repo.maven.apache.org/maven2") ||
                        url.startsWith("https://repo1.maven.org/maven2")) {
                        repo.url = googleMavenMirror
                    }
                }
            }
        }
    }
    repositories {
        maven {
            name = "GoogleMavenCentralMirror"
            url = googleMavenMirror
        }
        all { ArtifactRepository repo ->
            if (repo instanceof MavenArtifactRepository) {
                def url = repo.url.toString()
                if (url.startsWith("https://repo.maven.apache.org/maven2") ||
                    url.startsWith("https://repo1.maven.org/maven2")) {
                    repo.url = googleMavenMirror
                }
            }
        }
    }
}
EOF

# Warm backend Gradle wrapper and dependencies
(cd backend && ./gradlew --no-daemon testClasses)

# Install frontend dependencies
if [ ! -d frontend/node_modules ]; then
  (cd frontend && npm ci --no-audit --no-fund)
else
  (cd frontend && npm install --no-audit --no-fund)
fi
