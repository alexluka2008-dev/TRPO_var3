const fs = require('fs');
const path = require('path');
const YAML = require('yaml');

function generateOpenApiSpec() {
  const outputPath = path.join(__dirname, '..', '..', 'openapi.yaml');
  const rawYaml = fs.readFileSync(outputPath, 'utf8');
  const spec = YAML.parse(rawYaml);

  spec.servers = [{ url: '/', description: 'Текущий сервер (Render / Localhost)' }];
  fs.writeFileSync(outputPath, YAML.stringify(spec), 'utf8');

  return spec;
}

module.exports = { generateOpenApiSpec };
