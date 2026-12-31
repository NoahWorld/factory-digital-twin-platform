export type RequestContext = {
  status?: number;
  method?: string;
  path?: string;
  cause?: unknown;
};

export class ApiRequestError extends Error {
  constructor(
    readonly code: string,
    readonly requestId: string | undefined,
    message: string,
    readonly context: RequestContext = {},
  ) {
    super(message, { cause: context.cause });
    this.name = "ApiRequestError";
  }
}

/** Explicitly reviewed local validation text; never wrap arbitrary server messages in this type. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

// Codes are the API contract. Never infer a cause from arbitrary server messages.
const userMessages: Readonly<Record<string, string>> = {
  archive_config_limit: "工程配置超过 14 MiB，请拆分后重试。",
  archive_resources_too_large: "工程最多包含 1,000 个资源，合计不超过 48 MiB，请精简后重试。",
  archive_resource_changed: "工程资源与入库记录不一致，请核对原项目的资源后重新导出。",
  invalid_archive_chunk: "工程包内的资源编码损坏，请重新导出。",
  invalid_archive_model: "工程包内的模型格式无效，请核对原项目中的模型。",
  project_create_forbidden: "当前账号没有新建项目的权限。",
  project_template_conflict: "模板已更新、已删除或不可访问，请刷新后重试。",
  project_template_limit: "个人模板已达到 50 份，请先清理不再使用的模板。",
  source_review_required: "请先在数据源中核对连接配置并保存，再采集数据。",
  dataset_cell_too_long: "字段内容超过 1024 字符，请选择更短的字段。",
  dataset_forbidden: "请先登录并确认项目访问权限。",
  dataset_in_use: "已有组件引用这个数据集，请先解除相应绑定并保存画布。",
  dataset_name_conflict: "当前项目已有同名数据集，请修改名称。",
  dataset_not_found: "该数据集已不存在，请刷新列表后重新选择。",
  component_source_in_use: "已有组件函数引用此数据源，请先更换函数来源并保存画布。",
  component_source_invalid: "请选择本项目已保存的 HTTP 或 WebSocket 数据源。",
  component_source_forbidden: "当前账号不能读取原始数据源样本。",
  dataset_source_in_use: "已有数据集引用此数据源，请先更换相关数据集的来源。",
  dataset_source_invalid: "请选择当前项目已保存的 REST 或 WebSocket 数据源。",
  dataset_array_required: "指定路径未返回数组，请检查数据所在位置。",
  dataset_field_missing: "部分记录缺少配置的字段，请核对字段路径。",
  dataset_type_mismatch: "数据类型与接口返回值不一致，请检查各列类型。",
  dataset_invalid_binding: "组件引用的字段或数据集不可用，请重新绑定。",
  asset_has_no_bindings: "这台设备尚未配置数据绑定。",
  equipment_binding_invalid: "面板与产品的指标标识或类型不一致，请刷新并核对。",
  monitor_ingest_forbidden: "当前账号没有现场采集权限。",
  equipment_conflict: "保存冲突，请检查重名、已有引用或其他人提交的修改，再刷新页面。",
  sample_conflict: "此时刻已存在其他采集数据，未覆盖原记录。",
  site_capture_unavailable: "GPU 重建服务尚未就绪。素材已保留，服务就绪后可开始生成。",
  site_capture_not_found: "写实漫游任务不存在，请重新读取任务列表。",
  site_capture_state_conflict: "任务状态已变化，请重新读取后再操作。",
  site_capture_request_conflict: "本次上传请求与已有任务不一致，请重新创建任务。",
  site_capture_sources_incomplete: "素材尚未全部上传，请继续上传未完成的文件。",
  site_capture_source_size: "素材实际大小与声明不符或超出限制，请检查原始文件。",
  site_capture_source_signature: "素材内容与文件格式不符，请使用原始图片或视频。",
  site_capture_queue_full: "重建队列已满，请等待已有任务完成。",
  site_capture_active: "该项目仍有重建任务，请先取消或等待完成。",
  site_capture_upload_busy: "该文件正在上传，请稍后读取任务状态再重试。",
  site_capture_timeout: "重建超过运行时限，请缩小采集范围或联系管理员。",
  site_capture_worker_interrupted: "重建工作节点已中断，素材已保留，可重新生成。",
  site_capture_worker_failed: "重建进程失败，请保留任务编号并联系管理员检查日志。",
  site_capture_result_invalid: "重建输出未通过完整性检查，请联系管理员。",
  site_capture_output_too_large: "重建结果超过大小限制，请缩小采集范围后重试。",
  site_capture_image_quality_insufficient: "有效画面不足，请使用更清晰、纹理丰富的原始素材。",
  site_capture_coverage_insufficient: "相机定位或空间覆盖不足，请补充相互重叠且位置不同的视角。",
  site_capture_reconstruction_failed: "空间重建失败，请检查画面重叠、反光与运动物体，并保留任务编号。",
  site_capture_training_failed: "写实优化失败，请联系管理员检查 GPU 和任务日志。",
  site_capture_resource_limit: "重建资源达到限制，请缩小采集范围或使用更高配置的 GPU。",
  site_capture_invalid_manifest: "重建任务输入清单无效，请保留任务编号并联系管理员。",
  site_capture_input_invalid: "素材不符合重建输入要求，请检查原始文件。",
  site_capture_image_decode_failed: "部分照片无法解码，请重新导出有效原图。",
  site_capture_video_invalid: "视频无法读取或超出采集限制，请使用符合要求的原始视频。",
  site_capture_output_invalid: "重建输出未通过校验，结果未发布，请联系管理员。",
  site_capture_internal_error: "重建组件发生异常，请保留任务编号并联系管理员检查日志。",
  site_capture_worker_unavailable: "GPU 工作节点不可用，请联系管理员检查驱动和重建组件。",
  plant_project_forbidden: "你没有此仿真项目的操作权限。",
  plant_panel_exists: "这条产线已有面板，请关闭弹框后打开已有面板。",
  plant_panel_stale: "面板已更改或删除，请关闭编辑器并重新打开。",
  plant_chart_in_use: "这项组件仍被 2D 看板使用，请先从相应画布移除该组件并保存。",
  plant_panel_in_use: "此面板仍被 2D 看板使用。请先从相关画布移除整个面板并保存，再回来删除。",
  plant_panel_missing: "SMT 面板不存在或已删除，请刷新列表或重新选择面板。",
  plant_not_found: "仿真项目、版本或任务不存在，或你没有查看权限。",
  plant_queue_full: "任务队列已满，请等待已有任务完成。",
  plant_invalid_filename: "请上传文件名有效的 .spp 文件。",
  plant_active: "此项目尚有解析任务，请稍后再上传新版本。",
  plant_retry_invalid: "仅可重试最新失败版本或重新识别旧版设备信息。",
  plant_invalid_spp: "无法识别 SPP 工程，请检查文件并用 Plant Simulation 重新保存。",
  twin_tls_required: "安全模式要求加密连接，请检查接口和数据源地址。",
  twin_key_unavailable: "数据密钥不可用，请联系管理员检查配置。",
  twin_integrity_failed: "数据校验失败，已停止读取。请联系管理员核对密钥和数据完整性。",
  twin_seal_failed: "加密未完成，本次写入已取消。",
  plant_order_duplicate: "此版本已有相同订单编号，请更换编号。",
  plant_order_conflict: "订单已被修改或删除，请刷新后重试。",
  plant_version_not_ready: "当前版本尚未完成解析，请稍后重试。",
  plant_file_size: "SPP 工程不能为空或超过 100 MiB。",
  engineering_unavailable: "工程转换服务尚未就绪，请联系管理员检查转换组件。",
  engineering_format_unsupported: "当前支持 IFC 和 DXF；请先导出对应格式。",
  engineering_source_size: "源文件必须非空且不超过 100 MiB，请检查或拆分文件。",
  engineering_queue_full: "转换任务已达并发上限，请等待已有任务完成。",
  engineering_state_conflict: "任务状态已变化，请重新读取后再操作。",
  engineering_import_active: "该项目还有工程文件正在处理，请等待完成后再删除。",
  engineering_not_configured: "工程转换服务尚未配置，请联系管理员。",
  engineering_dependencies_missing: "工程转换组件不完整，请联系管理员检查离线安装包。",
  engineering_probe_failed: "工程转换服务检查失败，请联系管理员。",
  engineering_invalid_options: "生成参数不符合要求，请检查单位、图层、高度和标高。",
  engineering_invalid_file: "无法完整读取源文件，请在原软件检查并重新导出。",
  engineering_unsupported_format: "当前支持 IFC 和 DXF；请先导出对应格式。",
  engineering_import_not_found: "转换任务不存在，请重新读取任务列表。",
  engineering_import_conflict: "任务状态已变化，请重新读取后再操作。",
  engineering_source_too_large: "源文件过大，请按楼层或区域拆分后导入。",
  engineering_output_too_large: "生成的 GLB 超过大小限制，请拆分源文件后导入。",
  engineering_upload_failed: "源文件保存失败，请重新导入。",
  engineering_upload_interrupted: "源文件上传未完成，请确认网络正常后重新导入。",
  engineering_worker_interrupted: "转换进程已中断，请重新生成或联系管理员。",
  engineering_timeout: "转换超过运行时限，请拆分源文件后重试。",
  engineering_result_missing: "转换结果不完整，请保留任务编号并联系管理员。",
  engineering_model_missing: "生成的模型文件缺失，请保留任务编号并联系管理员。",
  engineering_worker_failed: "转换进程未完成，请保留任务编号并联系管理员。",
  engineering_precision_loss: "源坐标过大或几何过细，无法保留所需精度。请启用坐标居中，必要时拆分或调整模型后重试。",
  engineering_unit_mismatch: "选定单位与文件声明不一致，请检查图纸单位。",
  invalid_credentials: "账号或密码不正确，请重新输入。",
  unauthenticated: "登录状态已失效，请重新登录。",
  login_rate_limited: "登录尝试过于频繁，请 15 分钟后重试。",
  forbidden: "你没有操作权限，请联系管理员。",
  permission_denied: "你没有操作权限，请联系管理员。",
  module_access_denied: "此模块尚未授权，请联系管理员。",
  origin_denied: "当前访问地址未获允许，请联系管理员。",
  invalid_bootstrap_token: "初始化凭证不正确，请重新确认。",
  already_initialized: "平台已完成初始化，请刷新后登录。",
  user_not_found: "账号不存在，请刷新列表后重试。",
  user_inactive: "账号已停用，请先恢复账号。",
  user_active: "账号已经启用，请刷新列表。",
  self_admin_required: "不能移除自己的超级管理员权限。",
  deletion_forbidden: "当前账号不能删除已保存的内容。",
  self_delete_forbidden: "不能停用当前登录的账号。",
  last_admin_required: "请至少保留一位启用的超级管理员。",
  admin_modules_fixed: "超级管理员已拥有全部模块权限。",
  constraint_conflict: "内容重复或仍被使用，请检查后重试。",
  request_too_large: "内容过大，请缩小文件后重试。",
  invalid_input: "输入内容不符合要求，请检查后重试。",
  resource_in_use: "资源仍被使用，请确认引用后再删除。",
  internal_error: "服务暂时异常，请稍后重试。",
  network_error: "连接失败，请检查网络后重试。",
  invalid_response: "服务返回异常，请稍后重试。",
  publication_read_only: "公开链接仅供查看，请登录后编辑。",
  publication_not_found: "公开链接已失效，请联系项目负责人。",
  source_profile_denied: "当前项目未获此连接授权，请核对授权名、地址和主题或视图。",
  source_subscription_denied: "MQTT 服务拒绝订阅，请检查主题权限。",
  source_auth_failed: "数据源认证失败，请联系管理员检查服务端凭据。",
  source_view_required: "请选择已授权的 PostgreSQL 视图或物化视图。",
  source_view_row_count: "视图应只返回一行当前数据，请检查视图内容。",
  source_query_failed: "读取数据库视图失败，请检查视图及只读权限。",
  source_busy: "数据源连接繁忙，请稍后重试。",
  credential_provider_not_configured: "服务端尚未配置凭据提供方，请清空凭据引用或联系管理员。",
  upstream_websocket_not_implemented: "当前后端尚未支持 WebSocket 数据源，请更新 Java 后端。",
  source_origin_denied: "接口地址未获允许，请联系管理员添加业务来源。",
  invalid_source_url: "接口地址无效，请检查地址和连接方式。",
  invalid_subscription_json: "订阅消息格式不正确，请填写有效的 JSON。",
  source_http_error: "业务接口返回异常，请检查接口服务。",
  source_connection_failed: "无法连接数据源，请检查服务地址和连接状态。",
  source_socket_closed: "数据源连接已断开，请检查服务状态。",
  source_timeout: "业务接口响应超时，请检查服务和超时设置。",
  source_payload_too_large: "接口数据过大，请缩小返回内容。",
  invalid_source_payload: "接口数据结构不符合要求，请检查返回内容。",
  invalid_source_json: "接口未返回有效的 JSON，请检查接口服务。",
  invalid_source_timestamp: "接口采样时间无效，请检查时间字段。",
  source_clock_error: "接口采样时间异常，请检查业务服务器时间。",
  invalid_source_sequence: "接口数据序号无效，请检查接口服务。",
  source_sequence_regressed: "接口时间或序号发生回退，已暂停动作。请修正接口后重新保存配置。",
  source_timestamp_reused: "接口数据已变化但采样时间未更新，已暂停动作。",
  source_point_missing: "绑定字段缺失或类型不符，请检查接口字段。",
  source_point_out_of_range: "接口数据超出设置范围，请检查数据和动作范围。",
  source_binary_not_supported: "订阅接口需要返回 JSON 文本，请检查接口格式。",
  source_discovery_failed: "后端无法读取接口配置，正在重试。请联系管理员。",
  source_worker_capacity_exceeded: "后端接口采集繁忙，正在重试。",
  motion_source_capacity_exceeded: "运行中的接口项目过多，请联系管理员。",
  source_test_interrupted: "接口检查已中断，请重试。",
  legacy_simulation_removed: "旧版平台模拟已停用，请重新接入业务接口。",
  twin_revision_conflict: "接口配置已变化，请重新加载后再保存。",
  twin_animation_conflict: "绑定模型的原生动画仍在播放，请先关闭该模型动画。",
};

function userMessage(error: ApiRequestError): string {
  if (error.context.status === 404 && error.context.path === "/api/v1/test-business/handling-cell/state") return "测试业务接口尚未启用，请联系管理员更新后端服务。";
  if (Object.hasOwn(userMessages, error.code)) return userMessages[error.code];
  const status = error.context.status;
  if (status === 400 || status === 422) return "输入内容不符合要求，请检查后重试。";
  if (status === 401) return "身份验证未通过，请重新登录。";
  if (status === 403) return "本次操作被拒绝，请联系管理员。";
  if (status === 404) return "内容不存在，请刷新后重试。";
  if (status === 409) return "数据已发生变化，请刷新后重试。";
  if (status === 429) return "请求过于频繁，请稍后重试。";
  if (status !== undefined && status >= 500) return "服务暂时异常，请稍后重试。";
  return "操作未完成，请重试或联系管理员。";
}

export function errorPresentation(reason: unknown): { message: string } {
  if (reason instanceof ApiRequestError) return { message: userMessage(reason) };
  if (reason instanceof UserFacingError) return { message: reason.message };
  if (reason instanceof DOMException && reason.name === "AbortError") return { message: "操作已取消。" };
  return { message: "操作未完成，请重试或联系管理员。" };
}

const reportedErrors = new WeakSet<object>();
const diagnosticIdentifier = (value: string | undefined): string | undefined =>
  value === undefined ? undefined : /^[a-zA-Z0-9_.-]{1,128}$/.test(value) ? value : "[redacted]";

function diagnosticPath(path: string): string {
  try {
    return new URL(path, "http://dtwin.invalid").pathname
      .replace(/\/(?:share|tokens?)\/[^/]+/gi, "/[redacted]");
  } catch (reason) {
    // A malformed diagnostic path must not replace the original failure or expose the raw value.
    if (!(reason instanceof TypeError)) throw reason;
    return "[redacted]";
  }
}

function diagnosticSource(reason: Error): { source?: string; sourceUnavailable?: true } {
  // Stack is optional diagnostic data and may be an accessor supplied by third-party code.
  // Its failure must not prevent reporting the original error's safe metadata.
  let stack: unknown;
  try { stack = reason.stack; } catch { return { sourceUnavailable: true }; }
  if (typeof stack !== "string") return {};
  // Exclude the message line and log locations only: no stack text, paths, URL queries or arguments.
  const source = stack.split("\n").slice(1).flatMap((line) => {
    if (/[?#]/.test(line)) return [];
    const location = line.match(/\b([\w.-]+\.(?:m?js|tsx?):\d+:\d+)\)?\s*$/)?.[1];
    return location ? [location] : [];
  }).slice(0, 6).join(", ") || undefined;
  return source ? { source } : {};
}

type DiagnosticContext = {
  operation: string;
  projectId?: string | null;
  canvasNodeId?: string | null;
  instanceId?: string | null;
  decorationId?: string | null;
  assetId?: string | null;
  originProjectId?: string | null;
  linkedProjectId?: string | null;
  templateId?: string | null;
  ruleId?: string | null;
  targetProjectId?: string | null;
  correlationId?: string | null;
  assetRecordId?: string | null;
  revision?: number | null;
  sequence?: number | null;
  failureCount?: number | null;
  bindingIds?: readonly string[];
  targetProjectIds?: readonly string[];
  allowedOriginProjectIds?: readonly string[];
};

/** Keep diagnostics useful without logging arbitrary response text, bodies, credentials or causes. */
export function reportError(reason: unknown, context?: DiagnosticContext): void {
  if (typeof reason === "object" && reason !== null) {
    if (reportedErrors.has(reason)) return;
    reportedErrors.add(reason);
  }
  const diagnostic: Record<string, string | number | boolean | undefined> = {
    name: reason instanceof ApiRequestError ? "ApiRequestError"
      : reason instanceof UserFacingError ? "UserFacingError"
      : reason instanceof TypeError ? "TypeError"
      : reason instanceof RangeError ? "RangeError"
      : reason instanceof SyntaxError ? "SyntaxError"
      : reason instanceof ReferenceError ? "ReferenceError"
      : reason instanceof URIError ? "URIError"
      : reason instanceof EvalError ? "EvalError"
      : reason instanceof Error ? "Error" : "NonError",
  };
  if (reason instanceof Error) Object.assign(diagnostic, diagnosticSource(reason));
  if (context) {
    for (const key of ["operation", "projectId", "canvasNodeId", "instanceId", "decorationId", "assetId", "originProjectId", "linkedProjectId", "templateId", "ruleId", "targetProjectId", "correlationId", "assetRecordId"] as const) {
      const value = context[key];
      if (value != null) diagnostic[key] = diagnosticIdentifier(value);
    }
    for (const key of ["revision", "sequence", "failureCount"] as const) {
      const value = context[key];
      if (value != null && Number.isFinite(value)) diagnostic[key] = value;
    }
    for (const key of ["bindingIds", "targetProjectIds", "allowedOriginProjectIds"] as const) {
      const ids = context[key];
      if (ids) diagnostic[key] = ids.slice(0, 100).map((id) => diagnosticIdentifier(id)).join(", ");
    }
  }
  if (reason instanceof ApiRequestError) {
    diagnostic.code = diagnosticIdentifier(reason.code);
    diagnostic.status = reason.context.status;
    diagnostic.method = diagnosticIdentifier(reason.context.method);
    diagnostic.requestId = diagnosticIdentifier(reason.requestId);
    if (reason.context.path) {
      diagnostic.path = diagnosticPath(reason.context.path);
    }
  }
  console.error("[DTwin] 操作失败", diagnostic);
}

export const errorMessage = (reason: unknown): string => {
  reportError(reason);
  return errorPresentation(reason).message;
};
