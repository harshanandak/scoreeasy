import UIKit
import Capacitor

class ScoreEasyBridgeController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ScoreCardPlugin())
    }
}

@objc(ScoreCardPlugin)
class ScoreCardPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    let identifier = "ScoreCardPlugin"
    let jsName = "ScoreCard"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)]
    private var pending: CAPPluginCall?
    private var tempDirectory: URL?

    @objc func save(_ call: CAPPluginCall) {
        guard let encoded = call.getString("data"), let png = Data(base64Encoded: encoded),
              let filename = call.getString("filename"), filename.hasSuffix(".png"),
              filename == (filename as NSString).lastPathComponent else {
            call.reject("Invalid PNG")
            return
        }
        DispatchQueue.main.async {
            guard self.pending == nil, let presenter = self.bridge?.viewController,
                  presenter.presentedViewController == nil else {
                call.reject("Cannot open the save picker")
                return
            }
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            self.tempDirectory = directory
            do {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                let file = directory.appendingPathComponent(filename)
                try png.write(to: file, options: .atomic)
                let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
                picker.delegate = self
                self.pending = call
                presenter.present(picker, animated: true)
            } catch {
                self.cleanup()
                call.reject("Could not save the PNG")
            }
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        pending?.resolve(["saved": !urls.isEmpty])
        cleanup()
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pending?.resolve(["saved": false])
        cleanup()
    }

    private func cleanup() {
        if let directory = tempDirectory { try? FileManager.default.removeItem(at: directory) }
        tempDirectory = nil
        pending = nil
    }
}
