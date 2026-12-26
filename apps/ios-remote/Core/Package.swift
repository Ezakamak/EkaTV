// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "EkaRemoteCore",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [.library(name: "EkaRemoteCore", targets: ["EkaRemoteCore"])],
    targets: [
        .target(name: "EkaRemoteCore"),
        .testTarget(name: "EkaRemoteCoreTests", dependencies: ["EkaRemoteCore"]),
    ]
)
