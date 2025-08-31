module "payment-codes-table" {
  source      = "../../aws-terraform-modules/modules/sets/dynamodb/table-ttl"
  region      = "${module.config.region}"
  environment = "${module.config.environment_name}"
  domain      = "${local.domain}"

  name       = "${local.name}"
  table_name = "payment-codes-table"

  hash_key       = "paymentId"
  attribute_name = "paymentId"
  attribute_type = "S"

  range_key      = "contactId"
  range_key_type = "S"

  attributes = [
    {
      name = "contactId"
      type = "S"
    },
  ]

  local_secondary_index_map = [
    {
      name            = "paymentId-contactId-index"
      range_key       = "contactId"
      projection_type = "ALL"
    },
  ]

  read_capacity  = "${module.config.dynamodb_read_capacity * 5}"
  write_capacity = "${module.config.dynamodb_write_capacity * 4}"
}

output "payment-codes-table-pretty" {
  value = "${module.payment-codes-table.pretty}"
}

output "payment-codes-table-ssm-key" {
  value = "${module.payment-codes-table.ssm-key}"
}
