# deployment sets

module "wc-card-save-request-table" {
  source      = "../../aws-terraform-modules/modules/sets/dynamodb/table"
  region      = "${module.config.region}"
  environment = "${module.config.environment_name}"
  domain      = "${local.domain}"

  name       = "${local.name}"
  table_name = "wc-card-save-request-table"
  hash_key   = "id"

  write_capacity = "${module.config.dynamodb_write_capacity}"
  read_capacity  = "${module.config.dynamodb_read_capacity}"
}

output "pretty-wc-card-save-request-table" {
  value = "${module.wc-card-save-request-table.pretty}"
}

output "wc-card-save-request-table-ssm-key" {
  value = "${module.wc-card-save-request-table.ssm-key}"
}

module "service-expose-ls" {
  source         = "../../aws-terraform-modules/modules/sets/vpc/service-exposer"
  region         = "${module.config.region}"
  environment    = "${module.config.environment_name}"
  domain         = "${local.domain}"
  domain_exposed = "ls"
  name           = "${local.name}"
  vpc_az_count   = "${module.config.vpc_az_count}"

  lb_custom_name_enabled = "true"
  lb_custom_name         = "fs-payment-ls-vpce"
}

output "pretty-expose-ls" {
  value = "${module.service-expose-ls.pretty}"
}
